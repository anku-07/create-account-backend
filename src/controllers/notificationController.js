const notificationService = require('../services/notificationService');
const AppError = require('../utils/AppError');

const HEARTBEAT_MS = 15000;
const MAX_STREAM_AGE_MS = 15 * 60 * 1000;

/**
 * GET /api/notifications/stream
 */
const streamNotifications = async (req, res, next) => {
  let stream;
  let closePromise;
  let heartbeat;
  let expiry;
  const closeStream = () => {
    closePromise ??= stream.close().catch((error) => {
      console.error('Could not close notification stream:', error.message);
    });
    return closePromise;
  };

  try {
    const subscription = await notificationService.openNotificationStream(req.user._id);
    stream = subscription.stream;
    if (res.destroyed) return;
    res.once('close', closeStream);

    // Open the MongoDB cursor before telling the client to fetch its saved list.
    let change = await stream.tryNext();
    if (res.destroyed) return;

    const lifetime = Math.min(MAX_STREAM_AGE_MS, (req.authExpiresAt ?? Infinity) - Date.now());
    if (lifetime <= 0) throw new AppError('Access token expired', 401);

    res.set({
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      'X-Accel-Buffering': 'no',
    });
    res.flushHeaders();
    res.write('event: ready\ndata: {}\n\n');

    expiry = setTimeout(() => res.end(), lifetime);
    heartbeat = setInterval(() => {
      if (!res.write(': keep-alive\n\n')) res.end();
    }, HEARTBEAT_MS);

    while (!res.destroyed && !res.writableEnded) {
      if (change) {
        const notification = notificationService.formatNotification(change.fullDocument, subscription.accountId);
        if (!res.write(`event: notification\ndata: ${JSON.stringify(notification)}\n\n`)) break;
      }
      change = await stream.next();
    }
  } catch (error) {
    if (!res.destroyed && !res.headersSent) return next(error);
    if (!res.destroyed && !res.writableEnded) {
      console.error('Notification stream interrupted:', error.message);
    }
  } finally {
    clearInterval(heartbeat);
    clearTimeout(expiry);
    if (res.headersSent && !res.destroyed && !res.writableEnded) res.end();
    res.removeListener('close', closeStream);
    if (stream) await closeStream();
  }
};

const getNotifications = async (req, res, next) => {
  try {
    const notifications = await notificationService.getNotifications(req.user._id);
    return res.status(200).json({ success: true, data: { notifications } });
  } catch (error) {
    return next(error);
  }
};

const markRead = async (req, res, next) => {
  try {
    const notification = await notificationService.markNotificationRead(req.user._id, req.params.id);
    return res.status(200).json({ success: true, data: { notification } });
  } catch (error) {
    return next(error);
  }
};

module.exports = { getNotifications, markRead, streamNotifications };
