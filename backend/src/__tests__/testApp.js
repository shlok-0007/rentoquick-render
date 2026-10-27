/**
 * Minimal Express app for testing — does NOT call connectDB, initRedis,
 * or server.listen. Only registers the routes under test.
 */
'use strict';

// Set test env before any module loads
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_secret';
process.env.GROQ_API_KEY = process.env.GROQ_API_KEY || 'test_groq_key';
process.env.GROQ_MODEL = process.env.GROQ_MODEL || 'llama-3.1-8b-instant';

const express = require('express');
const helmet = require('helmet');
const cors = require('cors');

const app = express();
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Minimal security — don't let helmet block tests
app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors());

// Health route
app.get('/api/health', (req, res) => {
  res.json({
    success: true,
    message: 'RentoQuick API is running',
    storage: 'MongoDB',
    timestamp: new Date().toISOString(),
  });
});

// AI routes
const aiRoutes = require('../routes/ai');
app.use('/api/ai', aiRoutes);

// 404
app.use((req, res) => {
  res.status(404).json({ success: false, message: `Route ${req.originalUrl} not found` });
});

module.exports = app;
