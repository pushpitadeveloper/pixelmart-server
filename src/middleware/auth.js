import { fromNodeHeaders } from 'better-auth/node';
import { auth } from '../config/auth.js';

export async function verifyToken(req, res, next) {
  const session = await auth.api.getSession({ headers: fromNodeHeaders(req.headers) });
  if (!session) return res.status(401).json({ message: 'Login required or session expired' });
  if (session.user.status === 'blocked') {
    return res.status(403).json({ message: 'Your account is blocked' });
  }
  req.user = session.user;
  next();
}

const allow = (role) => (req, res, next) =>
  req.user?.role === role ? next() : res.status(403).json({ message: 'Forbidden' });

export const verifyAdmin = allow('admin');
export const verifySeller = allow('seller');
export const verifyBuyer = allow('buyer');
