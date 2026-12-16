"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import type { AgentNotification } from "@/lib/agents/repository";
import styles from "./AgentWorkspace.module.css";

export function AgentNotificationCenter() {
  const [notifications, setNotifications] = useState<AgentNotification[]>([]);
  const load = useCallback(async () => {
    const response = await fetch("/api/agent/notifications", { cache: "no-store" });
    const payload = await response.json();
    if (response.ok) setNotifications(payload.notifications ?? []);
  }, []);
  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);
  const markRead = async (id: string) => {
    await fetch("/api/agent/notifications", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ notificationId: id }) });
    await load();
  };
  const unread = notifications.filter((item) => !item.readAt).length;
  return (
    <article className={styles.panel}>
      <div className={styles.panelHeader}><h2>Notifications <span className={styles.badge}>{unread}</span></h2><Link href="/agent/mandates">Voir les mandats</Link></div>
      <div className={styles.athleteList}>
        {notifications.map((item) => <div className={styles.collaborator} key={item.id}>
          <div><strong>{item.title}</strong><p className={styles.muted}>{item.body}</p></div>
          <div className={styles.inlineActions}><Link href={item.actionHref}>Ouvrir</Link>{!item.readAt ? <button type="button" onClick={() => void markRead(item.id)}>Marquer comme lu</button> : null}</div>
        </div>)}
        {notifications.length === 0 ? <p className={styles.muted}>Aucune notification.</p> : null}
      </div>
    </article>
  );
}
