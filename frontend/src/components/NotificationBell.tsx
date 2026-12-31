import { useCallback, useEffect, useRef, useState } from 'react';
import { Bell, Check, CheckCheck, Loader2, RefreshCw } from 'lucide-react';
import { dashboardService, type NotificationItem } from '../services/dashboardService';
import { extractApiError } from '../services/subjectCatalogService';
import { useToast } from './ui/toastContext';

export function NotificationBell() {
  const { showToast } = useToast();
  const [open, setOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [markingAll, setMarkingAll] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const fetchUnreadCount = useCallback(async () => {
    try {
      const res = await dashboardService.listNotifications({ page: 1, limit: 1, isRead: false });
      setUnreadCount(res.pagination.total);
    } catch {
      // Keep quiet on passive badge fetch; opening the popover surfaces any API error cleanly
    }
  }, []);

  const fetchNotifications = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [listRes, unreadRes] = await Promise.all([
        dashboardService.listNotifications({ page: 1, limit: 10 }),
        dashboardService.listNotifications({ page: 1, limit: 1, isRead: false }),
      ]);
      setItems(listRes.items);
      setUnreadCount(unreadRes.pagination.total);
    } catch (err) {
      setError(extractApiError(err, 'Unable to load notifications.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchUnreadCount();
  }, [fetchUnreadCount]);

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const handleToggle = () => {
    const next = !open;
    setOpen(next);
    if (next) {
      void fetchNotifications();
    }
  };

  const handleMarkRead = async (item: NotificationItem) => {
    if (item.isRead) return;
    try {
      await dashboardService.markNotificationRead(item.id);
      setItems((prev) => prev.map((n) => (n.id === item.id ? { ...n, isRead: true } : n)));
      setUnreadCount((c) => Math.max(0, c - 1));
    } catch (err) {
      showToast('error', extractApiError(err, 'Could not mark notification as read.'));
    }
  };

  const handleMarkAllRead = async () => {
    setMarkingAll(true);
    try {
      const updated = await dashboardService.markAllNotificationsRead();
      setItems((prev) => prev.map((n) => ({ ...n, isRead: true })));
      setUnreadCount(0);
      if (updated > 0) showToast('success', `Marked ${updated} notification(s) as read.`);
    } catch (err) {
      showToast('error', extractApiError(err, 'Could not mark all notifications as read.'));
    } finally {
      setMarkingAll(false);
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={handleToggle}
        aria-expanded={open}
        aria-label={`Notifications${unreadCount > 0 ? ` (${unreadCount} unread)` : ''}`}
        className="relative inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
      >
        <Bell className="h-4.5 w-4.5" aria-hidden="true" />
        {unreadCount > 0 && (
          <span className="absolute -right-1 -top-1 flex min-h-4.5 min-w-4.5 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold leading-none text-white">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="region"
          aria-label="Notifications panel"
          className="absolute right-0 z-50 mt-2 w-80 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl sm:w-96"
        >
          <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
            <div>
              <p className="text-sm font-semibold text-slate-900">Notifications</p>
              <p className="text-xs text-slate-500">
                {unreadCount > 0 ? `${unreadCount} unread` : 'All caught up'}
              </p>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => void fetchNotifications()}
                disabled={loading}
                aria-label="Refresh notifications"
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
              </button>
              {unreadCount > 0 && (
                <button
                  type="button"
                  disabled={markingAll}
                  onClick={() => void handleMarkAllRead()}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  Mark all
                </button>
              )}
            </div>
          </div>

          <div className="max-h-96 overflow-y-auto">
            {loading ? (
              <div className="flex items-center justify-center py-10 text-xs text-slate-500">
                <Loader2 className="mr-2 h-4 w-4 animate-spin text-blue-600" aria-hidden="true" />
                Loading notifications...
              </div>
            ) : error ? (
              <div className="p-4 text-center">
                <p className="text-xs text-rose-700">{error}</p>
                <button
                  type="button"
                  onClick={() => void fetchNotifications()}
                  className="mt-2 rounded-lg bg-rose-600 px-3 py-1 text-xs font-medium text-white hover:bg-rose-700"
                >
                  Retry
                </button>
              </div>
            ) : items.length === 0 ? (
              <div className="px-4 py-10 text-center">
                <Bell className="mx-auto h-6 w-6 text-slate-300" aria-hidden="true" />
                <p className="mt-2 text-xs font-medium text-slate-700">No notifications yet</p>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Real alerts from exams, assignments, attendance, and messages appear here.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-slate-100">
                {items.map((item) => (
                  <li
                    key={item.id}
                    className={`px-4 py-3 ${item.isRead ? 'bg-white' : 'bg-blue-50/50'}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-slate-900">{item.title}</p>
                        <p className="mt-0.5 line-clamp-2 text-xs text-slate-600">{item.body}</p>
                        <p className="mt-1 text-[10px] text-slate-400">
                          {new Date(item.createdAt).toLocaleString()}
                        </p>
                      </div>
                      {!item.isRead && (
                        <button
                          type="button"
                          onClick={() => void handleMarkRead(item)}
                          title="Mark as read"
                          aria-label="Mark as read"
                          className="shrink-0 rounded-md border border-blue-200 bg-white p-1 text-blue-700 hover:bg-blue-50"
                        >
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
