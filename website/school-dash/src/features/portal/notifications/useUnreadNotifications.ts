"use client";
// Unread count of the signed-in staff member's inbox (hm_notifications), for a bell in the portal shell. Shares the
// /me/notifications listener (same collection and filter).
import { useCollection } from "@/lib/useCollection";
import { useStaffProfile } from "@/lib/portal/useStaffProfile";
import type { NotificationDoc } from "./logic";

export function useUnreadNotifications() {
  const { staffId, user, crew } = useStaffProfile();
  const rows = useCollection<NotificationDoc>("hm_notifications", !!user && !!staffId && !crew, [["teacherId", "==", staffId]]).rows;
  return rows.filter((n) => n.teacherId === staffId && !n.read).length;
}
