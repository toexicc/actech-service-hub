import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, Check, CheckCheck, X, Wrench, MessageCircle, Package } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { useNotifications } from '@/hooks/useNotifications';
import { formatManilaDate, displayDateTime } from '@/lib/timezone';
import { parseISO } from 'date-fns';
import { toZonedTime } from 'date-fns-tz';
import { ServicePreviewButton } from "@/components/ServicePreviewButton";

const TIMEZONE = 'Asia/Manila';

interface NotificationDropdownProps {
  userId: string | null;
  userRole?: string;
  onOpenMessaging?: (conversationId?: string) => void;
}

// Format date to Manila timezone
const formatLocalTime = (dateString: string) => {
  try {
    return displayDateTime(dateString, 'MMM d, yyyy h:mm a');
  } catch {
    return dateString;
  }
};

// Get date key for grouping (YYYY-MM-DD in Manila timezone)
const getDateKey = (dateString: string) => {
  try {
    const date = parseISO(dateString);
    const manilaDate = toZonedTime(date, TIMEZONE);
    if (isNaN(manilaDate.getTime())) return "Unknown";
    const year = manilaDate.getFullYear();
    const month = String(manilaDate.getMonth() + 1).padStart(2, '0');
    const day = String(manilaDate.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  } catch {
    return "Unknown";
  }
};

// Format date for divider display (in Manila timezone)
const formatDateDivider = (dateKey: string) => {
  if (dateKey === "Unknown") return "Unknown Date";
  
  const date = new Date(dateKey + "T00:00:00+08:00"); // Manila timezone offset
  const today = toZonedTime(new Date(), TIMEZONE);
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);
  
  if (date.toDateString() === today.toDateString()) {
    return "Today";
  } else if (date.toDateString() === yesterday.toDateString()) {
    return "Yesterday";
  } else {
    return new Intl.DateTimeFormat('en-US', {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
      year: date.getFullYear() !== today.getFullYear() ? 'numeric' : undefined
    }).format(date);
  }
};

// Group notifications by date
const groupNotificationsByDate = (notifications: any[]) => {
  const groups: { [key: string]: any[] } = {};
  
  notifications.forEach(notification => {
    const dateKey = getDateKey(notification.createdAt);
    if (!groups[dateKey]) {
      groups[dateKey] = [];
    }
    groups[dateKey].push(notification);
  });
  
  // Sort date keys in descending order (most recent first)
  const sortedKeys = Object.keys(groups).sort((a, b) => {
    if (a === "Unknown") return 1;
    if (b === "Unknown") return -1;
    return b.localeCompare(a);
  });
  
  return sortedKeys.map(key => ({
    date: key,
    label: formatDateDivider(key),
    notifications: groups[key]
  }));
};

export const NotificationDropdown = ({ userId, userRole, onOpenMessaging }: NotificationDropdownProps) => {
  const navigate = useNavigate();
  const [isOpen, setIsOpen] = useState(false);
  // Always load notifications on mount - don't wait for dropdown to open
  const { notifications, unreadCount, markAsRead, markAllAsRead, loading, requestPermission } = useNotifications(userId, true);
  const [activeTab, setActiveTab] = useState<'services' | 'messages' | 'others'>('services');
  const [showPreview, setShowPreview] = useState(false);
  const [previewNotification, setPreviewNotification] = useState<typeof notifications[0] | null>(null);
  const seenIdsRef = useRef<Set<string> | null>(null);
  const previewTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  // Tab buckets. Services is the catch-all so no category can ever be invisible.
  const messageNotifications = notifications.filter((n) => n.type === 'message');
  const otherNotifications = notifications.filter((n) => n.type === 'part_request' || n.type === 'others');
  const serviceNotifications = notifications.filter(
    (n) => n.type !== 'message' && n.type !== 'part_request' && n.type !== 'others',
  );

  // Show preview only for genuinely new notification ids (not on count changes)
  useEffect(() => {
    if (!notifications.length) return;

    const currentIds = new Set(notifications.map((n) => n.id));

    // First load: remember what already existed, don't pop anything.
    if (!seenIdsRef.current) {
      seenIdsRef.current = currentIds;
      return;
    }

    const newest = notifications.find((n) => !n.read && !seenIdsRef.current!.has(n.id));
    seenIdsRef.current = currentIds;

    if (newest) {
      setPreviewNotification(newest);
      setShowPreview(true);
      if (previewTimeoutRef.current) clearTimeout(previewTimeoutRef.current);
      previewTimeoutRef.current = setTimeout(() => setShowPreview(false), 5000);
    }
  }, [notifications]);

  // Cleanup timeout on unmount
  useEffect(() => {
    return () => {
      if (previewTimeoutRef.current) {
        clearTimeout(previewTimeoutRef.current);
      }
    };
  }, []);

  const handleDismissPreview = () => {
    setShowPreview(false);
    if (previewTimeoutRef.current) {
      clearTimeout(previewTimeoutRef.current);
    }
  };

  const handleNotificationClick = (notification: typeof notifications[0]) => {
    // Mark as read
    if (!notification.read) {
      markAsRead(notification.id);
    }

    // Navigate based on notification type and user role
    if (notification.type === 'service_update' || notification.type === 'new_inquiry') {
      const serviceId = notification.serviceId;
      if (serviceId) {
        const isAdmin = userRole === 'admin' || userRole === 'management';
        if (isAdmin) {
          // ManageClient auto-loads using ?serviceId=
          navigate(`/manage-client?serviceId=${encodeURIComponent(serviceId)}`);
        } else {
          // ServiceUpdate will auto-load using ?serviceId=
          navigate(`/service-update?serviceId=${encodeURIComponent(serviceId)}`);
        }
      }
    } else if (notification.type === 'message') {
      // Open the messaging panel on the originating conversation when known
      onOpenMessaging?.(notification.threadId);
    } else if (notification.type === 'part_request' && ['Stock movement needs approval', 'Stock change rejected'].includes(notification.title)) {
      navigate('/inventory-management?tab=movements');
    } else if (notification.type === 'part_request' && notification.title === 'New part request') {
      navigate('/inventory-management?tab=requests');
    } else if (notification.type === 'part_request' && notification.title.startsWith('Purchase order')) {
      // Purchase order to approve / approved / sent back / cancelled: open that purchase order.
      navigate(notification.link?.startsWith('/inventory-management') ? notification.link : '/inventory-management?tab=purchase-orders');
    } else if (notification.type === 'part_request' || notification.type === 'others') {
      // Check if it's a transfer notification with a direct chat link
      const serviceId = notification.serviceId;
      if (serviceId?.startsWith('chat:')) {
        const chatLink = serviceId.replace('chat:', '');
        if (chatLink) {
          window.open(chatLink, '_blank');
          return;
        }
      }
      
      // Check if it's a "Part Received" notification - navigate to service page
      const isPartReceived = notification.title === 'Part Received';
      
      if (isPartReceived && serviceId) {
        const isAdmin = userRole === 'admin' || userRole === 'management';
        if (isAdmin) {
          navigate(`/manage-client?serviceId=${encodeURIComponent(serviceId)}`);
        } else {
          navigate(`/service-update?serviceId=${encodeURIComponent(serviceId)}`);
        }
      } else if (serviceId) {
        // Part request updates open the ticket, where its requests are listed under Parts
        const isAdmin = userRole === 'admin' || userRole === 'management';
        navigate(isAdmin
          ? `/manage-client?serviceId=${encodeURIComponent(serviceId)}`
          : `/service-update?serviceId=${encodeURIComponent(serviceId)}`);
      } else {
        navigate(userRole === 'management' ? '/inventory-management?tab=requests' : '/parts-availability');
      }
    }
  };

  const handlePreviewClick = () => {
    if (previewNotification) {
      handleNotificationClick(previewNotification);
    }
    setShowPreview(false);
  };

  const getNotificationIcon = (type: string, title?: string) => {
    // Check for cancelled notifications first - must be before type switch
    if (title && title.toLowerCase().includes('cancelled')) {
      return '🚫';
    }
    
    switch (type) {
      case 'service_update':
        return '🔧';
      case 'new_inquiry':
        return '📋';
      case 'message':
        return '💬';
      case 'part_request':
      case 'others':
        return '📦';
      default:
        return '🔔';
    }
  };

  return (
    <div className="relative">
      {/* Notification Preview Popup */}
      {showPreview && previewNotification && (
        <div 
          className="absolute right-0 top-12 w-96 bg-card border border-border rounded-lg shadow-lg z-50 animate-in fade-in slide-in-from-top-2 duration-100"
          onClick={handlePreviewClick}
        >
          <div className="flex items-start gap-2 p-3 cursor-pointer hover:bg-accent/50 rounded-lg">
            <span className="text-lg">{getNotificationIcon(previewNotification.type, previewNotification.title)}</span>
            <div className="flex-1 min-w-0">
              <p className="font-medium text-sm">{previewNotification.title}</p>
              <p className="text-xs text-muted-foreground whitespace-pre-wrap">{previewNotification.message}</p>
            </div>
            {previewNotification.serviceId && !String(previewNotification.serviceId).startsWith("chat:") && (
              <ServicePreviewButton serviceId={previewNotification.serviceId} className="shrink-0" />
            )}
            <Button
              variant="ghost"
              size="icon"
              className="h-6 w-6 shrink-0"
              onClick={(e) => {
                e.stopPropagation();
                handleDismissPreview();
              }}
            >
              <X className="h-3 w-3" />
            </Button>
          </div>
        </div>
      )}

      <DropdownMenu
        open={isOpen}
        onOpenChange={(open) => {
          setIsOpen(open);
          // iOS/Safari only grants permission from a user gesture
          if (open) requestPermission();
        }}
      >
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" className="relative">
            <Bell className="h-5 w-5" />
            {unreadCount > 0 && (
              <span className="absolute -top-1 -right-1 h-5 w-5 rounded-full bg-destructive text-destructive-foreground text-xs flex items-center justify-center">
                {unreadCount > 9 ? '9+' : unreadCount}
              </span>
            )}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-96">
          <div className="flex items-center justify-between px-3 py-2">
            <h4 className="font-semibold">Notifications</h4>
            {unreadCount > 0 && (
              <Button 
                variant="ghost" 
                size="sm" 
                onClick={markAllAsRead}
                className="h-8 text-xs"
              >
                <CheckCheck className="h-3 w-3 mr-1" />
                Mark all read
              </Button>
            )}
          </div>
          <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as 'services' | 'messages' | 'others')} className="w-full">
            <TabsList className="w-full grid grid-cols-3 h-9">
              <TabsTrigger value="services" className="text-xs flex items-center gap-1.5">
                <Wrench className="h-3.5 w-3.5" />
                Services
                {serviceNotifications.filter(n => !n.read).length > 0 && (
                  <span className="ml-1 h-4 w-4 rounded-full bg-destructive text-destructive-foreground text-[10px] flex items-center justify-center">
                    {serviceNotifications.filter(n => !n.read).length}
                  </span>
                )}
              </TabsTrigger>
              <TabsTrigger value="messages" className="text-xs flex items-center gap-1.5">
                <MessageCircle className="h-3.5 w-3.5" />
                Messages
                {messageNotifications.filter(n => !n.read).length > 0 && (
                  <span className="ml-1 h-4 w-4 rounded-full bg-destructive text-destructive-foreground text-[10px] flex items-center justify-center">
                    {messageNotifications.filter(n => !n.read).length}
                  </span>
                )}
              </TabsTrigger>
              <TabsTrigger value="others" className="text-xs flex items-center gap-1.5">
                <Package className="h-3.5 w-3.5" />
                Others
                 {otherNotifications.filter(n => !n.read).length > 0 && (
                   <span className="ml-1 h-4 w-4 rounded-full bg-destructive text-destructive-foreground text-[10px] flex items-center justify-center">
                     {otherNotifications.filter(n => !n.read).length}
                   </span>
                 )}
              </TabsTrigger>
            </TabsList>

            <TabsContent value="services" className="mt-0">
              <ScrollArea className="h-[350px]">
                {loading ? (
                  <div className="p-4 text-center text-muted-foreground">Loading...</div>
                ) : serviceNotifications.length === 0 ? (
                  <div className="p-4 text-center text-muted-foreground">No service notifications</div>
                ) : (
                  groupNotificationsByDate(
                    serviceNotifications.slice(0, 20)
                  ).map((group) => (
                    <div key={group.date}>
                      <div className="px-3 py-2 bg-muted/50 border-b sticky top-0">
                        <p className="text-xs font-semibold text-muted-foreground">{group.label}</p>
                      </div>
                      {group.notifications.map((notification) => (
                        <DropdownMenuItem
                          key={notification.id}
                          className={`flex flex-col items-start p-3 cursor-pointer ${
                            !notification.read ? 'bg-accent/50' : ''
                          }`}
                          onClick={() => handleNotificationClick(notification)}
                        >
                          <div className="flex items-start gap-2 w-full">
                            <span className="text-lg">{getNotificationIcon(notification.type, notification.title)}</span>
                            <div className="flex-1 min-w-0">
                              <p className="font-medium text-sm">{notification.title}</p>
                              <p className="text-xs text-muted-foreground whitespace-pre-wrap">{notification.message}</p>
                              <p className="text-xs text-muted-foreground mt-1">
                                {formatLocalTime(notification.createdAt)}
                              </p>
                            </div>
                            {!notification.read && (
                              <div className="h-2 w-2 rounded-full bg-primary flex-shrink-0" />
                            )}
                          </div>
                        </DropdownMenuItem>
                      ))}
                    </div>
                  ))
                )}
              </ScrollArea>
            </TabsContent>

            <TabsContent value="messages" className="mt-0">
              <ScrollArea className="h-[350px]">
                {loading ? (
                  <div className="p-4 text-center text-muted-foreground">Loading...</div>
                ) : messageNotifications.length === 0 ? (
                  <div className="p-4 text-center text-muted-foreground">No message notifications</div>
                ) : (
                  groupNotificationsByDate(
                    messageNotifications.slice(0, 20)
                  ).map((group) => (
                    <div key={group.date}>
                      <div className="px-3 py-2 bg-muted/50 border-b sticky top-0">
                        <p className="text-xs font-semibold text-muted-foreground">{group.label}</p>
                      </div>
                      {group.notifications.map((notification) => (
                        <DropdownMenuItem
                          key={notification.id}
                          className={`flex flex-col items-start p-3 cursor-pointer ${
                            !notification.read ? 'bg-accent/50' : ''
                          }`}
                          onClick={() => handleNotificationClick(notification)}
                        >
                          <div className="flex items-start gap-2 w-full">
                            <span className="text-lg">{getNotificationIcon(notification.type, notification.title)}</span>
                            <div className="flex-1 min-w-0">
                              <p className="font-medium text-sm">{notification.title}</p>
                              <p className="text-xs text-muted-foreground whitespace-pre-wrap">{notification.message}</p>
                              <p className="text-xs text-muted-foreground mt-1">
                                {formatLocalTime(notification.createdAt)}
                              </p>
                            </div>
                            {!notification.read && (
                              <div className="h-2 w-2 rounded-full bg-primary flex-shrink-0" />
                            )}
                          </div>
                        </DropdownMenuItem>
                      ))}
                    </div>
                  ))
                )}
              </ScrollArea>
            </TabsContent>

            <TabsContent value="others" className="mt-0">
              <ScrollArea className="h-[350px]">
                {loading ? (
                  <div className="p-4 text-center text-muted-foreground">Loading...</div>
                 ) : otherNotifications.length === 0 ? (
                   <div className="p-4 text-center text-muted-foreground">No other notifications</div>
                 ) : (
                   groupNotificationsByDate(
                     otherNotifications.slice(0, 20)
                   ).map((group) => (
                    <div key={group.date}>
                      <div className="px-3 py-2 bg-muted/50 border-b sticky top-0">
                        <p className="text-xs font-semibold text-muted-foreground">{group.label}</p>
                      </div>
                      {group.notifications.map((notification) => (
                        <DropdownMenuItem
                          key={notification.id}
                          className={`flex flex-col items-start p-3 cursor-pointer ${
                            !notification.read ? 'bg-accent/50' : ''
                          }`}
                          onClick={() => handleNotificationClick(notification)}
                        >
                          <div className="flex items-start gap-2 w-full">
                            <span className="text-lg">{getNotificationIcon(notification.type, notification.title)}</span>
                            <div className="flex-1 min-w-0">
                              <p className="font-medium text-sm">{notification.title}</p>
                              <p className="text-xs text-muted-foreground whitespace-pre-wrap">{notification.message}</p>
                              <p className="text-xs text-muted-foreground mt-1">
                                {formatLocalTime(notification.createdAt)}
                              </p>
                            </div>
                            {!notification.read && (
                              <div className="h-2 w-2 rounded-full bg-primary flex-shrink-0" />
                            )}
                          </div>
                        </DropdownMenuItem>
                      ))}
                    </div>
                  ))
                )}
              </ScrollArea>
            </TabsContent>
          </Tabs>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
};
