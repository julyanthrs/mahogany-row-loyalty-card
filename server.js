// Vercel picks its entry file by name, and it must import express. Without this file it takes
// src/app.js, which only exports createApp, and crashes.
import 'express';
import './src/server.js';
