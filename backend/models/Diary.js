const mongoose = require('mongoose');

const commentSchema = new mongoose.Schema(
  {
    author: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    authorName: { type: String, required: true },
    content: {
      type: String,
      required: [true, 'Nội dung bình luận không được trống'],
      maxlength: [500, 'Bình luận tối đa 500 ký tự'],
    },
  },
  { timestamps: true }
);

const diarySchema = new mongoose.Schema(
  {
    author: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    title: {
      type: String,
      required: [true, 'Tiêu đề là bắt buộc'],
      trim: true,
      maxlength: [200, 'Tiêu đề tối đa 200 ký tự'],
    },
    content: {
      type: String,
      required: [true, 'Nội dung là bắt buộc'],
    },
    mood: {
      type: String,
      enum: ['happy', 'sad', 'angry', 'excited', 'anxious', 'calm', 'neutral'],
      default: 'neutral',
    },
    tags: [{ type: String, trim: true }],
    isPublic: {
      type: Boolean,
      default: false,
    },
    allowComments: {
      type: Boolean,
      default: true,
    },
    coverImage: {
      type: String,
      default: '',
    },
    comments: [commentSchema],
    views: {
      type: Number,
      default: 0,
    },
    eventDate: {
      type: Date,
      default: Date.now,
    },
  },
  { timestamps: true }
);

// Index for search
diarySchema.index({ title: 'text', content: 'text', tags: 'text' });
diarySchema.index({ author: 1, createdAt: -1 });
diarySchema.index({ isPublic: 1, createdAt: -1 });

module.exports = mongoose.model('Diary', diarySchema);
