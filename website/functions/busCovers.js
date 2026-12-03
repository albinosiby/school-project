// Replacement (cover) crew for a bus while its driver / helper is on leave (DATA_CONTRACT 14.12).
// The admin web writes schools/{sid}/tr_covers/cov_{leaveId}; this file puts the cover on the bus for the cover's dates and
// gives the bus back afterwards:
//   activate: cover's tr_crew.{busId, bus, coverFor, coverUntil} = the bus; tr_buses.{driverId,driver} (or attendant) = the cover;
//             the cover's own previous bus loses them for the period; status "active".
//   end:      the cover goes back to coverPrevBusId (or no bus), coverFor/coverUntil dropped; the bus goes back to the absent
//             person when their busId is still that bus; the previous bus gets the cover back; status "ended"/"cancelled".
// The absent person's tr_crew.busId never changes. The apps need nothing: rules derive the crew's bus from tr_crew.busId (14.7).
// Pure planners below (unit tested in busCovers.test.js); the factory wires the triggers like transport.js.
const crewNotices = require("./crewNotices");

const SEAT = { driver: { id: "driverId", name: "driver" }, attendant: { id: "attendantId", name: "attendant" } };
const seatOf = (role) => SEAT[role === "attendant" ? "attendant" : "driver"];
const LIVE = new Set(["scheduled", "active"]);
const { dayLabel, rangeLabel } = crewNotices;
const includes = (c, today) => !!c?.from && c.from <= today && (c.to || c.from) >= today;
const isLive = (c) => !!c && LIVE.has(c.status);
/** the same cover (person, bus, seat, absentee) before and after a write */
const sameCover = (a, b) => !!a && !!b && ["coverCrewId", "busId", "role", "absentCrewId"].every((k) => String(a[k] ?? "") === String(b[k] ?? ""));
/** keeps only the keys whose value differs from `doc` (`del` = remove the key, a no-op when it is absent) */
function diff(doc, patch, del) {
  const out = {};
  for (const [k, v] of Object.entries(patch)) {
    if (v === del) { if (doc && doc[k] !== undefined && doc[k] !== "") out[k] = del; }
    else if (!doc || doc[k] !== v) out[k] = v;
  }
  return Object.keys(out).length ? out : null;
}

/**
 * Patches that put the cover on the bus. `docs` = {crew (the cover's tr_crew), bus (tr_buses/{busId}), prevBus (the cover's
 * other bus, if any)}; every patch is null when nothing changes, so re-running is a no-op. `prevBusId` = the bus the cover
 * leaves for the period: their own busId at first activation, afterwards the stored coverPrevBusId.
 */
function planActivate(cover, docs, { del = null, label } = {}) {
  const { crew, bus, prevBus } = docs;
  if (!crew || !bus) return { skip: !crew ? "cover crew missing" : "bus missing" };
  const seat = seatOf(cover.role);
  const covering = crew.coverFor === cover.absentCrewId && crew.busId === cover.busId;
  const prevBusId = covering ? String(cover.coverPrevBusId ?? "") : crew.busId && crew.busId !== cover.busId ? String(crew.busId) : "";
  const busName = label ?? crewNotices.busLabel(bus);
  return {
    prevBusId,
    crew: diff(crew, { busId: cover.busId, bus: busName, coverFor: cover.absentCrewId, coverUntil: cover.to || cover.from }, del),
    bus: diff(bus, { [seat.id]: cover.coverCrewId, [seat.name]: crew.name ?? cover.coverName ?? "" }, del),
    prevBus: prevBusId && prevBus && prevBus[seat.id] === cover.coverCrewId ? { [seat.id]: del, [seat.name]: del } : null,
    cover: diff(cover, { status: "active", coverPrevBusId: prevBusId }, del),
  };
}

/**
 * Patches that end a cover. `docs` = {crew (cover), bus, absent (the absent person's tr_crew), prevBus (tr_buses/{coverPrevBusId})}.
 * The cover goes back to the previous bus only while its seat is free (or still theirs), else to no bus. `status` is what the
 * cover doc should read afterwards (null = leave the doc alone, e.g. it was deleted or now names someone else).
 */
function planEnd(cover, docs, { del = null, status = "ended" } = {}) {
  const { crew, bus, absent, prevBus } = docs;
  const seat = seatOf(cover.role);
  const out = { crew: null, bus: null, prevBus: null, cover: null };
  const covering = !!crew && crew.coverFor === cover.absentCrewId;
  const onBus = covering && crew.busId === cover.busId;
  const prevFree = !!prevBus && (!prevBus[seat.id] || prevBus[seat.id] === cover.coverCrewId);
  if (onBus) {
    out.crew = diff(crew, prevFree
      ? { busId: cover.coverPrevBusId, bus: crewNotices.busLabel(prevBus), coverFor: del, coverUntil: del }
      : { busId: del, bus: del, coverFor: del, coverUntil: del }, del);
    if (prevFree) out.prevBus = diff(prevBus, { [seat.id]: cover.coverCrewId, [seat.name]: crew.name ?? cover.coverName ?? "" }, del);
  } else if (covering) out.crew = diff(crew, { coverFor: del, coverUntil: del }, del); // the office moved them meanwhile
  if (bus && bus[seat.id] === cover.coverCrewId) {
    const back = absent && absent.busId === cover.busId && absent.role === cover.role;
    out.bus = back ? diff(bus, { [seat.id]: cover.absentCrewId, [seat.name]: absent.name ?? cover.absentName ?? "" }, del) : { [seat.id]: del, [seat.name]: del };
  }
  if (status) out.cover = diff(cover, { status }, del);
  return out;
}

/**
 * What a tr_covers write asks for: `end` the before assignment (it was active and is gone, replaced, cancelled or over;
 * `endStatus` = the status to write, null to leave the doc), `activate` the after one, or `expire` a scheduled cover whose
 * dates passed without it ever running.
 */
function coverAction(before, after, today) {
  const out = { end: false, endStatus: null, activate: false, expire: false };
  if (before?.status === "active" && (!after || !sameCover(before, after) || !isLive(after) || !includes(after, today))) {
    out.end = true;
    out.endStatus = after && sameCover(before, after) && isLive(after) ? "ended" : null;
  }
  if (isLive(after) && includes(after, today)) out.activate = true;
  else if (after?.status === "scheduled" && (after.to || after.from) < today) out.expire = true;
  return out;
}

/** The cover's one push when assigned (new cover, another person, or revived after a cancel), while the dates are not over. */
function assignmentNotice(before, after, today, bus) {
  if (!isLive(after) || !after.coverCrewId || (after.to || after.from) < today) return null;
  if (before && isLive(before) && before.coverCrewId === after.coverCrewId) return null;
  const label = bus ? crewNotices.busLabel(bus) : String(after.bus ?? "").trim() || "a bus";
  return {
    type: "transport", title: "Cover duty",
    body: [`You're covering ${label}`, rangeLabel(after.from, after.to), after.absentName ? `for ${after.absentName}` : ""].filter(Boolean).join(" · "),
    route: crewNotices.crewRoute(after.role === "attendant" ? "attendant" : "driver", "home"),
  };
}

/** The daily run: what to do with one live cover today. */
function dailyStep(cover, today) {
  if (!isLive(cover)) return null;
  if ((cover.to || cover.from) < today) return cover.status === "active" ? "end" : "expire";
  return includes(cover, today) ? "activate" : null;
}

function factory({ db, istToday, safe }) {
  const { logger } = require("firebase-functions/v2");
  const { onSchedule } = require("firebase-functions/v2/scheduler");
  const { onDocumentWritten } = require("firebase-functions/v2/firestore");
  const { FieldValue } = require("firebase-admin/firestore");
  const del = FieldValue.delete();
  const S = (sid) => db.collection("schools").doc(sid);
  const stamp = () => ({ updatedAt: new Date().toISOString(), updatedBy: "functions" });
  const data = (snap) => (snap?.exists ? snap.data() : null);
  const put = (tx, ref, patch) => { if (patch) tx.update(ref, { ...patch, ...stamp() }); };
  /** which docs a plan touched (for the log; the patches hold FieldValue sentinels) */
  const touched = (p) => (p?.skip ? p.skip : Object.keys(p ?? {}).filter((k) => p[k] && typeof p[k] === "object"));

  async function activate(sid, id, cover) {
    return db.runTransaction(async (tx) => {
      const ref = S(sid).collection("tr_covers").doc(id);
      const fresh = data(await tx.get(ref));
      if (!fresh || !sameCover(fresh, cover) || !isLive(fresh)) return null; // changed since the event: its own trigger handles it
      const crewRef = S(sid).collection("tr_crew").doc(fresh.coverCrewId), busRef = S(sid).collection("tr_buses").doc(fresh.busId);
      const [crew, bus] = (await tx.getAll(crewRef, busRef)).map(data);
      // the bus the cover leaves for the period (same rule as planActivate's prevBusId)
      const covering = crew?.coverFor === fresh.absentCrewId && crew?.busId === fresh.busId;
      const prevId = covering ? fresh.coverPrevBusId : crew?.busId && crew.busId !== fresh.busId ? crew.busId : "";
      const prevRef = prevId ? S(sid).collection("tr_buses").doc(prevId) : null;
      const prevBus = prevRef ? data(await tx.get(prevRef)) : null;
      const plan = planActivate(fresh, { crew, bus, prevBus }, { del });
      if (plan.skip) return plan;
      put(tx, crewRef, plan.crew); put(tx, busRef, plan.bus);
      if (prevRef) put(tx, prevRef, plan.prevBus);
      if (plan.cover) tx.update(ref, { ...plan.cover, ...(fresh.status !== "active" ? { activatedAt: new Date().toISOString() } : {}), ...stamp() });
      return plan;
    });
  }

  /** ends `cover` (the data the assignment was made with); `status` null leaves the cover doc as it is */
  async function end(sid, id, cover, status) {
    return db.runTransaction(async (tx) => {
      const ref = S(sid).collection("tr_covers").doc(id);
      const refs = [S(sid).collection("tr_crew").doc(cover.coverCrewId), S(sid).collection("tr_buses").doc(cover.busId), S(sid).collection("tr_crew").doc(cover.absentCrewId || "-")];
      const prevRef = cover.coverPrevBusId && cover.coverPrevBusId !== cover.busId ? S(sid).collection("tr_buses").doc(cover.coverPrevBusId) : null;
      const [crew, bus, absent, current] = (await tx.getAll(...refs, ref)).map(data);
      const prevBus = prevRef ? data(await tx.get(prevRef)) : null;
      const plan = planEnd(cover, { crew, bus, absent, prevBus }, { del, status: status && current ? status : null });
      put(tx, refs[0], plan.crew); put(tx, refs[1], plan.bus);
      if (prevRef) put(tx, prevRef, plan.prevBus);
      if (plan.cover && current) tx.update(ref, { ...plan.cover, endedAt: new Date().toISOString(), ...stamp() });
      return plan;
    });
  }

  async function expire(sid, id) {
    const ref = S(sid).collection("tr_covers").doc(id);
    await db.runTransaction(async (tx) => {
      const c = data(await tx.get(ref));
      if (c?.status === "scheduled") tx.update(ref, { status: "ended", endedAt: new Date().toISOString(), ...stamp() });
    });
  }

  // The office assigns, changes or removes a cover (or deletes the doc): apply at once when its dates include today.
  const onBusCoverWritten = onDocumentWritten("schools/{sid}/tr_covers/{id}", safe("onBusCoverWritten", async (e) => {
    const { sid, id } = e.params;
    const before = e.data?.before?.data() ?? null, after = e.data?.after?.data() ?? null;
    const today = istToday();
    const act = coverAction(before, after, today);
    if (act.end) logger.info("cover ended", { sid, id, status: act.endStatus, touched: touched(await end(sid, id, before, act.endStatus)) });
    if (act.activate) logger.info("cover active", { sid, id, touched: touched(await activate(sid, id, after)) });
    else if (act.expire) await expire(sid, id);
    const crewSnap = after?.coverCrewId ? await S(sid).collection("tr_crew").doc(after.coverCrewId).get() : null;
    const bus = after?.busId ? data(await S(sid).collection("tr_buses").doc(after.busId).get()) : null;
    const notice = assignmentNotice(before, after, today, bus);
    const uid = crewSnap?.get("authUid");
    if (notice && uid) await require("./appMessaging").appMessaging().direct(sid, uid, `cover:${id}:${after.coverCrewId}`, notice);
  }));

  // 00:10 India time: covers starting today go on their bus, covers that ended yesterday give it back (14.12).
  const busCoversDaily = onSchedule({ schedule: "10 0 * * *", timeZone: "Asia/Kolkata" }, async () => {
    const today = istToday();
    let changed = 0;
    for (const school of await db.collection("schools").listDocuments()) {
      const snap = await school.collection("tr_covers").where("status", "in", ["scheduled", "active"]).get();
      for (const d of snap.docs) {
        const step = dailyStep(d.data(), today);
        if (!step) continue;
        try {
          if (step === "activate") await activate(school.id, d.id, d.data());
          else if (step === "end") await end(school.id, d.id, d.data(), "ended");
          else await expire(school.id, d.id);
          changed++;
        } catch (error) {
          logger.warn("cover step failed", { sid: school.id, id: d.id, step, error: String(error) });
        }
      }
    }
    logger.info("bus covers", { today, changed });
  });

  return { onBusCoverWritten, busCoversDaily };
}

module.exports = Object.assign(factory, { planActivate, planEnd, coverAction, assignmentNotice, dailyStep, rangeLabel, dayLabel, sameCover });
