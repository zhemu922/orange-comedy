"use client";

import * as Toast from "@radix-ui/react-toast";
import { AlertCircle, CircleCheck, Info, X } from "lucide-react";
import { createContext, useCallback, useContext, useId, useState, type ReactNode } from "react";
import { Button } from "./button";

type NotificationKind = "success" | "error" | "info";
type Notification = { id: string; message: string; kind: NotificationKind };
type Notifications = {
  notify: (id: string, message: string, kind: NotificationKind) => void;
  dismiss: (id: string) => void;
};
const NotificationContext = createContext<Notifications | null>(null);
const presentation = {
  success: { title: "操作完成", icon: CircleCheck, duration: 5_000 },
  error: { title: "操作失败", icon: AlertCircle, duration: 8_000 },
  info: { title: "提示", icon: Info, duration: 5_000 },
};

export function NotificationProvider({ children }: { children: ReactNode }) {
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const dismiss = useCallback((id: string) => {
    setNotifications((current) => current.filter((item) => item.id !== id));
  }, []);
  const notify = useCallback((id: string, message: string, kind: NotificationKind) => {
    setNotifications((current) => {
      if (current.some((item) => item.id === id && item.message === message && item.kind === kind))
        return current;
      return [...current.filter((item) => item.id !== id), { id, message, kind }].slice(-3);
    });
  }, []);

  return (
    <NotificationContext.Provider value={{ notify, dismiss }}>
      <Toast.Provider swipeDirection="right" label="通知">
        {children}
        {notifications.map(({ id, message, kind }) => {
          const { title, icon: Icon, duration } = presentation[kind];
          return (
            <Toast.Root
              key={`${id}:${message}`}
              className={`global-notification global-notification-${kind}`}
              duration={duration}
              type={kind === "error" ? "foreground" : "background"}
              onOpenChange={(open) => {
                if (!open) dismiss(id);
              }}
            >
              <Icon size={19} aria-hidden="true" className="global-notification-icon" />
              <div className="global-notification-content">
                <Toast.Title className="global-notification-title">{title}</Toast.Title>
                <Toast.Description className="global-notification-description">
                  {message}
                </Toast.Description>
              </div>
              <Toast.Close asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="关闭提示"
                  className="global-notification-close"
                >
                  <X size={16} />
                </Button>
              </Toast.Close>
            </Toast.Root>
          );
        })}
        <Toast.Viewport className="global-notification-viewport" aria-label="通知（F8 聚焦）" />
      </Toast.Provider>
    </NotificationContext.Provider>
  );
}

/** Scoped setters preserve existing action APIs without keeping notices in page layout. */
export function useNotificationChannel() {
  const context = useContext(NotificationContext);
  if (!context) throw new Error("NotificationProvider is required");
  const { notify, dismiss } = context;
  const channel = useId();
  const setError = useCallback(
    (message: string) => {
      const id = `${channel}:error`;
      if (message) notify(id, message, "error");
      else dismiss(id);
    },
    [channel, notify, dismiss],
  );
  const setNotice = useCallback(
    (message: string) => {
      const id = `${channel}:success`;
      if (message) notify(id, message, "success");
      else dismiss(id);
    },
    [channel, notify, dismiss],
  );
  return { setError, setNotice };
}
