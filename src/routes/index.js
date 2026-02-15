import express from 'express';
import webhookController from '../controllers/webhookController.js';

const router = express.Router();

// GET webhook route for verification
router.get('/webhook', (req, res) => webhookController.verifyWebhook(req, res));

// POST webhook route to receive messages
router.post('/webhook', (req, res) => webhookController.handleWebhook(req, res));

// Health check route
router.get('/health', (req, res) => {
  res.status(200).json({ 
    status: 'healthy', 
    timestamp: new Date().toISOString(),
    service: 'Deun Daily Tracker' 
  });
});

// Root route
router.get('/', (req, res) => {
  res.status(200).json({ 
    message: 'Deun Daily Tracker API is running',
    description: 'A smart task management bot for WhatsApp',
    endpoints: {
      health: '/health',
      webhook: '/webhook'
    }
  });
});

export default router;