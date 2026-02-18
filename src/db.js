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
    // Production-safe: Only add columns if they don't exist
    // Do not create tables or constraints for existing production database
    
    // Add name column if it doesn't exist (safe for production)
    try {
      await pool.query(`
        ALTER TABLE users 
        ADD COLUMN IF NOT EXISTS name VARCHAR(100)
      `);
    } catch (error) {
      console.log('Users table name column already exists or other issue:', error.message);
    }

    // Add task_type column if it doesn't exist (safe for production)
    try {
      await pool.query(`
        ALTER TABLE tasks 
        ADD COLUMN IF NOT EXISTS task_type VARCHAR(20) DEFAULT 'sprint'
      `);
    } catch (error) {
      console.log('Tasks table task_type column already exists or other issue:', error.message);
    }

    // Drop NOT NULL constraint from sprint_number if it exists (safe for production)
    try {
      const constraintCheck = await pool.query(`
        SELECT is_nullable 
        FROM information_schema.columns 
        WHERE table_name = 'tasks' 
        AND column_name = 'sprint_number'
      `);
      
      if (constraintCheck.rows.length > 0 && constraintCheck.rows[0].is_nullable === 'NO') {
        await pool.query(`
          ALTER TABLE tasks 
          ALTER COLUMN sprint_number DROP NOT NULL
        `);
        console.log('Sprint number NOT NULL constraint dropped successfully');
      }
    } catch (error) {
      console.log('Sprint number null constraint check/drop issue:', error.message);
    }

    // Create notes table for daily notes
    try {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS notes (
          id SERIAL PRIMARY KEY,
          note_id VARCHAR(50) UNIQUE NOT NULL,
          phone_number VARCHAR(20) NOT NULL,
          user_name VARCHAR(100),
          note_content TEXT NOT NULL,
          note_date DATE NOT NULL,
          created_at TIMESTAMP DEFAULT NOW()
        )
      `);
    } catch (error) {
      console.log('Notes table creation issue:', error.message);
    }

    // Create task_history table for tracking task changes
    try {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS task_history (
          id SERIAL PRIMARY KEY,
          task_id VARCHAR(50) NOT NULL,
          phone_number VARCHAR(20) NOT NULL,
          action_type VARCHAR(20) NOT NULL,
          old_value TEXT,
          new_value TEXT,
          field_changed VARCHAR(50),
          created_at TIMESTAMP DEFAULT NOW()
        )
      `);
    } catch (error) {
      console.log('Task history table creation issue:', error.message);
    }

    console.log('Database tables initialized successfully');
  } catch (error) {
    console.error('Error initializing database:', error);
  }
};

export { pool, initDatabase };