import { Router } from 'express';
import { db } from '../../config/db.js';
import { verifyToken } from '../../middleware/auth.js';

const router = Router();
const run = (name, pipeline) => db.collection(name).aggregate(pipeline).toArray();
const count = (name, filter = {}) => db.collection(name).countDocuments(filter);
const group = (key, value = { $sum: 1 }) => [
  { $group: { _id: key, value } },
  { $sort: { _id: 1 } },
  { $project: { _id: 0, name: '$_id', value: 1 } },
];
const month = (field) => ({ $dateToString: { format: '%Y-%m', date: field } });
const total = (rows) => rows.reduce((sum, row) => sum + row.value, 0);

router.get('/', verifyToken, async (req, res) => {
  const { id, role } = req.user;

  if (role === 'admin') {
    const [users, sellers, buyers, products, pending, orders, revenue, signups, categories] =
      await Promise.all([
        count('users'), count('users', { role: 'seller' }), count('users', { role: 'buyer' }),
        count('products'), count('products', { status: 'pending' }), count('orders'),
        run('orders', [{ $match: { status: 'paid' } }, ...group(month('$paidAt'), { $sum: '$total' })]),
        run('users', group(month('$createdAt'))),
        run('products', group('$category')),
      ]);
    return res.json({
      cards: { Users: users, Sellers: sellers, Buyers: buyers, Products: products,
        'Pending approvals': pending, Orders: orders, 'Revenue (৳)': total(revenue) },
      charts: { 'Monthly revenue': revenue, 'User registrations': signups, 'Product categories': categories },
    });
  }

  if (role === 'seller') {
    const sold = [{ $match: { status: 'paid' } }, { $unwind: '$items' }, { $match: { 'items.sellerId': id } }];
    const [statuses, sales, earnings, best, rating] = await Promise.all([
      run('products', [{ $match: { sellerId: id } }, ...group('$status')]),
      run('orders', [...sold, ...group(month('$paidAt'), { $sum: '$items.price' })]),
      run('orders', [...sold, ...group(month('$paidAt'), { $sum: '$items.net' })]),
      run('orders', [...sold, ...group('$items.name')]),
      run('products', [{ $match: { sellerId: id, averageRating: { $gt: 0 } } },
        ...group(null, { $avg: '$averageRating' })]),
    ]);
    const status = (name) => statuses.find((s) => s.name === name)?.value ?? 0;
    return res.json({
      cards: { 'Total products': total(statuses), Approved: status('approved'), Pending: status('pending'),
        Rejected: status('rejected'), 'Total sales (৳)': total(sales), 'Earnings (৳)': total(earnings),
        'Average rating': rating[0]?.value ?? 0 },
      charts: { 'Monthly sales': sales, 'Monthly earnings': earnings,
        'Best selling products': best.sort((a, b) => b.value - a.value).slice(0, 5) },
    });
  }

  const [orders, reviews] = await Promise.all([
    db.collection('orders').find({ buyerId: id, status: 'paid' }).sort({ paidAt: -1 }).toArray(),
    count('reviews', { buyerId: id }),
  ]);
  res.json({
    cards: { 'Total purchases': orders.length, 'Total spent (৳)': orders.reduce((s, o) => s + o.total, 0),
      'Downloadable products': orders.flatMap((o) => o.items).length, 'Total reviews': reviews },
    charts: {},
    recent: orders.slice(0, 5).map((o) => ({ id: o._id, name: o.items[0].name, total: o.total })),
  });
});

export default router;