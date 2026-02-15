import express from 'express';
import dotenv from 'dotenv';
import routes from './routes/index.js';
import { initDatabase } from './db.js';
import fileService from './services/fileService.js';

// Load environment variables
dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Add request logging
app.use((req, res, next) => {
  console.log(`${new Date().toISOString()} - ${req.method} ${req.path}`);
  next();
});

// Routes
app.use('/', routes);

// Error handling middleware
app.use((error, req, res, next) => {
  console.error('Error:', error);
  res.status(500).json({ 
    error: 'Internal server error',
    message: process.env.NODE_ENV === 'development' ? error.message : 'Something went wrong'
  });
});

// 404 handler - catch all unmatched routes
app.use((req, res) => {
  res.status(404).json({ 
    error: 'Route not found',
    path: req.originalUrl 
  });
});

// Start server
async function startServer() {
  try {
    // Initialize database
    await initDatabase();
    
    // Setup periodic file cleanup (every hour)
    setInterval(async () => {
      try {
        await fileService.cleanupOldFiles();
      } catch (error) {
        console.error('Error during file cleanup:', error);
      }
    }, 60 * 60 * 1000); // 1 hour
    
    // Initial file cleanup on startup
    try {
      await fileService.cleanupOldFiles();
      console.log('✨ Initial file cleanup completed');
    } catch (error) {
      console.error('Error during initial file cleanup:', error);
    }
    
    // Start listening
    const server = app.listen(PORT, () => {
      console.log(`🚀 Deun Daily Tracker is running on port ${PORT}`);
      console.log(`📱 Webhook URL: https://your-domain.com/webhook`);
      console.log(`🏥 Health check: https://your-domain.com/health`);
      console.log(`📄 File exports: Enabled (CSV & PDF)`);
      console.log(`📅 Started at: ${new Date().toISOString()}`);
    });

    // Keep the server reference for graceful shutdown
    return server;
  } catch (error) {
    console.error('Error starting server:', error);
    process.exit(1);
  }
}

// Handle graceful shutdown
let server;

process.on('SIGINT', () => {
  console.log('\n🛑 Received SIGINT. Graceful shutdown...');
  if (server) {
    server.close(() => {
      console.log('Server closed.');
      process.exit(0);
    });
  } else {
    process.exit(0);
  }
});

process.on('SIGTERM', () => {
  console.log('\n Received SIGTERM. Graceful shutdown...');
  if (server) {
    server.close(() => {
      console.log('Server closed.');
      process.exit(0);
    });
  } else {
    process.exit(0);
  }
});

// Start the server
startServer().then((serverInstance) => {
  server = serverInstance;
}).catch((error) => {
  console.error('Failed to start server:', error);
  process.exit(1);
});