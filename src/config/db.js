import 'dotenv/config';
import { MongoClient } from 'mongodb';

export const client = new MongoClient(process.env.MONGODB_URI);
export const db = client.db('pixelmart');

export async function connectDB() {
  await client.connect();
  await Promise.all([
    db.collection('products').createIndex({ status: 1, createdAt: -1 }),
    db.collection('products').createIndex({ status: 1, totalSales: -1 }),
    db.collection('products').createIndex({ status: 1, category: 1, finalPrice: 1 }),
    db.collection('products').createIndex({ sellerId: 1 }),
    db.collection('sellerApplications').createIndex({ userId: 1 }, { unique: true }),
  ]);
}
