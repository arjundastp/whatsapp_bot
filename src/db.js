import pkg from 'pg';
const { Pool } = pkg;
import dotenv from 'dotenv';

dotenv.config();

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false
});

// Test the connection
pool.on('connect', () => {
  console.log('Connected to PostgreSQL database');
});

pool.on('error', (err) => {
  console.error('Unexpected error on idle client', err);
  process.exit(-1);
});

// Initialize database tables
const initDatabase = async () => {
  try {
    // Create users table
    await pool.query(`
      CREATE TABLE IF NOT EXISTS users (
        id SERIAL PRIMARY KEY,
        phone_number VARCHAR(20) UNIQUE NOT NULL,
        name VARCHAR(100),
        created_at TIMESTAMP DEFAULT NOW()
      )
    `);

    // Add name column to existing users table if it doesn't exist
    await pool.query(`
      ALTER TABLE users 
      ADD COLUMN IF NOT EXISTS name VARCHAR(100)
    `);

    // Create tasks table
    await pool.query(`
      CREATE TABLE IF NOT EXISTS tasks (
        id SERIAL PRIMARY KEY,
        task_id VARCHAR(50) UNIQUE NOT NULL,
        phone_number VARCHAR(20) NOT NULL,
        sprint_number INT NOT NULL,
        task_name TEXT NOT NULL,
        status VARCHAR(50) DEFAULT 'Not Started',
        remarks TEXT,
        task_date DATE NOT NULL,
        created_at TIMESTAMP DEFAULT NOW(),
        FOREIGN KEY (phone_number) REFERENCES users(phone_number) ON DELETE CASCADE
      )
    `);

    // Create feature_ideas table
    await pool.query(`
      CREATE TABLE IF NOT EXISTS feature_ideas (
        id SERIAL PRIMARY KEY,
        phone_number VARCHAR(20) NOT NULL,
        user_name VARCHAR(100),
        feature_idea TEXT NOT NULL,
        created_at TIMESTAMP DEFAULT NOW(),
        FOREIGN KEY (phone_number) REFERENCES users(phone_number) ON DELETE CASCADE
      )
    `);

    console.log('Database tables initialized successfully');
  } catch (error) {
    console.error('Error initializing database:', error);
  }
};

export { pool, initDatabase };