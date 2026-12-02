"use client";
// The teacher's own `ts_tests` plus the teaching data (classes, rosters, subjects), and the writes every online-tests
// view shares, each stamped the way the app's PrivateAdapter writes (`teacherId` = staffId, `ord`, updatedAt/By).
import { useCallback, useMemo } from "react";
import { useCollection } from "@/lib/useCollection";
import { portalStamp } from "../shared";
import { useTeachingData } from "../teaching";
import { endPatch, markPatch, newTsId, ordNow, ownTests, resultsOfTest, reusedTest, startPatch, type OnlineTest, type RawTest, type TestResult } from "./logic";

export function useOnlineTests() {
  const data = useTeachingData();
  const store = useCollection<RawTest>("ts_tests", data.teaching, [["teacherId", "==", data.staffId]]);
  // notices are only ever added: no listener
  const createNotice = useCollection<RawTest>("ts_notices", false).create;
  const tests = useMemo(() => ownTests(store.rows, data.staffId), [store.rows, data.staffId]);
  // graded answer sheets (server-written, functions/onlineTests.js); the teacher only adds marks for short answers
  const resultStore = useCollection<RawTest>("ts_test_results", data.teaching, [["teacherId", "==", data.staffId]]);
  const resultsOf = useCallback((testId: string) => resultsOfTest(resultStore.rows, testId, data.staffId), [resultStore.rows, data.staffId]);
  const uid = data.user?.id ?? "";
  const stamp = useCallback(() => portalStamp(data.staffId, uid), [data.staffId, uid]);

  const { create, update, remove } = store;
  const createTest = useCallback(async (doc: Record<string, unknown>) => {
    const id = newTsId();
    await create({ id, ...doc, ord: ordNow(), ...stamp() } as RawTest);
    return id;
  }, [create, stamp]);
  const updateTest = useCallback(async (id: string, patch: Record<string, unknown>) => { await update(id, { ...patch, ...stamp() } as Partial<RawTest>); }, [update, stamp]);
  const notify = useCallback(async (text: string) => {
    await createNotice({ id: newTsId(), text, at: new Date().toISOString(), ord: ordNow(), ...stamp() } as RawTest);
  }, [createNotice, stamp]);

  const actions = useMemo(() => ({
    start: (t: OnlineTest) => updateTest(t.id, startPatch()),
    end: (t: OnlineTest) => updateTest(t.id, endPatch(resultsOf(t.id))),
    reuse: (t: OnlineTest) => createTest(reusedTest(t, tests.length)),
    remove: (t: OnlineTest) => remove(t.id),
  }), [updateTest, createTest, remove, tests.length, resultsOf]);

  const updateResult = resultStore.update;
  const markAnswer = useCallback(async (t: OnlineTest, r: TestResult, questionId: string, marks: number) => {
    await updateResult(r.id, { ...markPatch(t, r, questionId, marks), ...stamp() } as Partial<RawTest>);
  }, [updateResult, stamp]);

  return { data, tests, ready: data.ready && store.ready, createTest, updateTest, notify, actions, resultsOf, resultsReady: resultStore.ready, markAnswer };
}
