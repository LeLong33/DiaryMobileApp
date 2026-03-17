const express = require('express');
const router = express.Router();
const User = require('../models/User');
const Diary = require('../models/Diary');
const { protect } = require('../middleware/auth');

const adminOnly = (req, res, next) => {
  if (req.user.role !== 'admin') return res.status(403).json({ success: false, message: 'Chỉ admin mới có quyền' });
  next();
};

// GET /api/admin/stats
router.get('/stats', protect, adminOnly, async (req, res) => {
  try {
    const [totalUsers, totalDiaries, publicDiaries] = await Promise.all([
      User.countDocuments(),
      Diary.countDocuments(),
      Diary.countDocuments({ isPublic: true }),
    ]);
    const totalComments = await Diary.aggregate([
      { $project: { commentCount: { $size: '$comments' } } },
      { $group: { _id: null, total: { $sum: '$commentCount' } } },
    ]);
    const sixMonthsAgo = new Date(); sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 6);
    const monthlyDiaries = await Diary.aggregate([
      { $match: { createdAt: { $gte: sixMonthsAgo } } },
      { $group: { _id: { year: { $year: '$createdAt' }, month: { $month: '$createdAt' } }, count: { $sum: 1 } } },
      { $sort: { '_id.year': 1, '_id.month': 1 } },
    ]);
    const moodStats = await Diary.aggregate([
      { $group: { _id: '$mood', count: { $sum: 1 } } },
      { $sort: { count: -1 } },
    ]);
    res.json({ success: true, data: { totalUsers, totalDiaries, publicDiaries, privateDiaries: totalDiaries - publicDiaries, totalComments: totalComments[0]?.total || 0, monthlyDiaries, moodStats } });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

// GET /api/admin/users
router.get('/users', protect, adminOnly, async (req, res) => {
  try {
    const { page = 1, limit = 10, search } = req.query;
    const query = search ? { $or: [{ username: new RegExp(search, 'i') }, { email: new RegExp(search, 'i') }] } : {};
    const [users, total] = await Promise.all([
      User.find(query).select('-password').sort({ createdAt: -1 }).skip((page-1)*limit).limit(Number(limit)),
      User.countDocuments(query),
    ]);
    const diaryCounts = await Diary.aggregate([
      { $match: { author: { $in: users.map(u => u._id) } } },
      { $group: { _id: '$author', count: { $sum: 1 } } },
    ]);
    const countMap = {};
    diaryCounts.forEach(d => { countMap[d._id.toString()] = d.count; });
    res.json({ success: true, data: users.map(u => ({ ...u.toObject(), diaryCount: countMap[u._id.toString()] || 0 })), pagination: { page: Number(page), total, pages: Math.ceil(total/limit) } });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

// DELETE /api/admin/users/:id
router.delete('/users/:id', protect, adminOnly, async (req, res) => {
  try {
    await Diary.deleteMany({ author: req.params.id });
    await User.findByIdAndDelete(req.params.id);
    res.json({ success: true, message: 'Xóa user thành công' });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

// PATCH /api/admin/users/:id/role
router.patch('/users/:id/role', protect, adminOnly, async (req, res) => {
  try {
    const user = await User.findByIdAndUpdate(req.params.id, { role: req.body.role }, { new: true }).select('-password');
    res.json({ success: true, data: user });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

// GET /api/admin/diaries
router.get('/diaries', protect, adminOnly, async (req, res) => {
  try {
    const { page = 1, limit = 10, search } = req.query;
    const query = search ? { $text: { $search: search } } : {};
    const [diaries, total] = await Promise.all([
      Diary.find(query).populate('author', 'username email').select('-comments').sort({ createdAt: -1 }).skip((page-1)*limit).limit(Number(limit)),
      Diary.countDocuments(query),
    ]);
    res.json({ success: true, data: diaries, pagination: { page: Number(page), total, pages: Math.ceil(total/limit) } });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

// DELETE /api/admin/diaries/:id
router.delete('/diaries/:id', protect, adminOnly, async (req, res) => {
  try {
    await Diary.findByIdAndDelete(req.params.id);
    res.json({ success: true, message: 'Xóa thành công' });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

module.exports = router;
