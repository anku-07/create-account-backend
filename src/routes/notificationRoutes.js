const express = require('express');
const { getNotifications, markRead, streamNotifications } = require('../controllers/notificationController');
const { protect } = require('../middleware/authMiddleware');

const router = express.Router();

router.use(protect);
router.get('/', getNotifications);
router.get('/stream', streamNotifications);
router.patch('/:id/read', markRead);

module.exports = router;
