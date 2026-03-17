const express = require('express');
const router = express.Router();
const { body, validationResult } = require('express-validator');
const Diary = require('../models/Diary');
const { protect, optionalAuth } = require('../middleware/auth');

// @GET /api/diaries - Get public diaries (guest + user)
router.get('/', optionalAuth, async (req, res) => {
  try {
    const { page = 1, limit = 10, search, mood, tag, author } = req.query;
    const skip = (page - 1) * limit;

    const query = { isPublic: true };
    if (search) query.$text = { $search: search };
    if (mood) query.mood = mood;
    if (tag) query.tags = { $in: [tag] };
    if (author) query.author = author;

    const [diaries, total] = await Promise.all([
      Diary.find(query)
        .populate('author', 'username avatar')
        .select('-comments')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(Number(limit)),
      Diary.countDocuments(query),
    ]);

    res.json({
      success: true,
      data: diaries,
      pagination: { page: Number(page), limit: Number(limit), total, pages: Math.ceil(total / limit) },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Lỗi server', error: error.message });
  }
});

// @GET /api/diaries/my - Get MY diaries (all - public + private)
router.get('/my', protect, async (req, res) => {
  try {
    const { page = 1, limit = 10, search, mood, isPublic } = req.query;
    const skip = (page - 1) * limit;

    const query = { author: req.user._id };
    if (search) query.$text = { $search: search };
    if (mood) query.mood = mood;
    if (isPublic !== undefined) query.isPublic = isPublic === 'true';

    const [diaries, total] = await Promise.all([
      Diary.find(query)
        .select('-comments')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(Number(limit)),
      Diary.countDocuments(query),
    ]);

    res.json({
      success: true,
      data: diaries,
      pagination: { page: Number(page), limit: Number(limit), total, pages: Math.ceil(total / limit) },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Lỗi server', error: error.message });
  }
});

// @GET /api/diaries/:id - Get single diary
router.get('/:id', optionalAuth, async (req, res) => {
  try {
    const diary = await Diary.findById(req.params.id)
      .populate('author', 'username avatar bio')
      .populate('comments.author', 'username avatar');

    if (!diary) return res.status(404).json({ success: false, message: 'Không tìm thấy bài viết' });

    // Check access: owner can always see, others only see public
    const isOwner = req.user && diary.author._id.toString() === req.user._id.toString();
    if (!diary.isPublic && !isOwner) {
      return res.status(403).json({ success: false, message: 'Bài viết này là riêng tư' });
    }

    // Increment views for non-owners
    if (!isOwner) {
      diary.views += 1;
      await diary.save();
    }

    res.json({ success: true, data: diary, isOwner });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Lỗi server', error: error.message });
  }
});

// @POST /api/diaries - Create diary
router.post(
  '/',
  protect,
  [
    body('title').trim().notEmpty().withMessage('Tiêu đề không được trống').isLength({ max: 200 }),
    body('content').notEmpty().withMessage('Nội dung không được trống'),
    body('mood').optional().isIn(['happy', 'sad', 'angry', 'excited', 'anxious', 'calm', 'neutral']),
    body('isPublic').optional().isBoolean(),
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ success: false, errors: errors.array() });
    }

    try {
      const { title, content, mood, tags, isPublic, allowComments, coverImage, eventDate } = req.body;

      const diary = await Diary.create({
        author: req.user._id,
        title, content, mood,
        tags: tags || [],
        isPublic: isPublic || false,
        allowComments: allowComments !== false,
        coverImage: coverImage || '',
        eventDate: eventDate || Date.now(),
      });

      res.status(201).json({ success: true, message: 'Tạo nhật ký thành công!', data: diary });
    } catch (error) {
      res.status(500).json({ success: false, message: 'Lỗi server', error: error.message });
    }
  }
);

// @PUT /api/diaries/:id - Update diary
router.put('/:id', protect, async (req, res) => {
  try {
    const diary = await Diary.findById(req.params.id);
    if (!diary) return res.status(404).json({ success: false, message: 'Không tìm thấy bài viết' });

    if (diary.author.toString() !== req.user._id.toString()) {
      return res.status(403).json({ success: false, message: 'Bạn không có quyền chỉnh sửa bài viết này' });
    }

    const { title, content, mood, tags, isPublic, allowComments, coverImage, eventDate } = req.body;
    const updates = {};
    if (title !== undefined) updates.title = title;
    if (content !== undefined) updates.content = content;
    if (mood !== undefined) updates.mood = mood;
    if (tags !== undefined) updates.tags = tags;
    if (isPublic !== undefined) updates.isPublic = isPublic;
    if (allowComments !== undefined) updates.allowComments = allowComments;
    if (coverImage !== undefined) updates.coverImage = coverImage;
    if (eventDate !== undefined) updates.eventDate = eventDate;

    const updated = await Diary.findByIdAndUpdate(req.params.id, updates, { new: true, runValidators: true });
    res.json({ success: true, message: 'Cập nhật thành công!', data: updated });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Lỗi server', error: error.message });
  }
});

// @DELETE /api/diaries/:id - Delete diary
router.delete('/:id', protect, async (req, res) => {
  try {
    const diary = await Diary.findById(req.params.id);
    if (!diary) return res.status(404).json({ success: false, message: 'Không tìm thấy bài viết' });

    if (diary.author.toString() !== req.user._id.toString() && req.user.role !== 'admin') {
      return res.status(403).json({ success: false, message: 'Bạn không có quyền xóa bài viết này' });
    }

    await diary.deleteOne();
    res.json({ success: true, message: 'Xóa bài viết thành công!' });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Lỗi server', error: error.message });
  }
});

// @PATCH /api/diaries/:id/toggle-public - Toggle visibility
router.patch('/:id/toggle-public', protect, async (req, res) => {
  try {
    const diary = await Diary.findById(req.params.id);
    if (!diary) return res.status(404).json({ success: false, message: 'Không tìm thấy bài viết' });

    if (diary.author.toString() !== req.user._id.toString()) {
      return res.status(403).json({ success: false, message: 'Không có quyền thay đổi' });
    }

    diary.isPublic = !diary.isPublic;
    await diary.save();

    res.json({
      success: true,
      message: diary.isPublic ? 'Bài viết đã được công khai' : 'Bài viết đã được đặt riêng tư',
      isPublic: diary.isPublic,
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Lỗi server', error: error.message });
  }
});

// @POST /api/diaries/:id/comments - Add comment
router.post('/:id/comments', protect, async (req, res) => {
  try {
    const diary = await Diary.findById(req.params.id);
    if (!diary) return res.status(404).json({ success: false, message: 'Không tìm thấy bài viết' });
    if (!diary.isPublic) return res.status(403).json({ success: false, message: 'Bài viết này là riêng tư' });
    if (!diary.allowComments) return res.status(403).json({ success: false, message: 'Bài viết không cho phép bình luận' });

    const { content } = req.body;
    if (!content?.trim()) return res.status(400).json({ success: false, message: 'Nội dung bình luận không được trống' });

    diary.comments.push({ author: req.user._id, authorName: req.user.username, content: content.trim() });
    await diary.save();

    const updatedDiary = await Diary.findById(req.params.id).populate('comments.author', 'username avatar');
    const newComment = updatedDiary.comments[updatedDiary.comments.length - 1];

    res.status(201).json({ success: true, message: 'Bình luận thành công!', data: newComment });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Lỗi server', error: error.message });
  }
});

// @DELETE /api/diaries/:id/comments/:commentId - Delete comment
router.delete('/:id/comments/:commentId', protect, async (req, res) => {
  try {
    const diary = await Diary.findById(req.params.id);
    if (!diary) return res.status(404).json({ success: false, message: 'Không tìm thấy bài viết' });

    const comment = diary.comments.id(req.params.commentId);
    if (!comment) return res.status(404).json({ success: false, message: 'Không tìm thấy bình luận' });

    const isCommentOwner = comment.author.toString() === req.user._id.toString();
    const isDiaryOwner = diary.author.toString() === req.user._id.toString();

    if (!isCommentOwner && !isDiaryOwner && req.user.role !== 'admin') {
      return res.status(403).json({ success: false, message: 'Không có quyền xóa bình luận' });
    }

    comment.deleteOne();
    await diary.save();

    res.json({ success: true, message: 'Xóa bình luận thành công!' });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Lỗi server', error: error.message });
  }
});

module.exports = router;
