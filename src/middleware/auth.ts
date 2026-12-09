import { NextFunction, Request, Response } from 'express';
import { adminAuth } from '../lib/firebase-admin.ts';
import { buildAuthContext, EffectiveAuthContext, getOrCreateProfile } from '../db/users.ts';

export interface AuthRequest extends Request {
  authContext?: EffectiveAuthContext;
}

// Sliding-window rate limiter per IP + bucket
const rateBuckets = new Map<string, number[]>();

export function rateLimit(maxRequests = 120, windowMs = 60_000) {
  return (req: Request, res: Response, next: NextFunction) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const key = `${ip}:${req.baseUrl}`;
    const now = Date.now();
    const history = (rateBuckets.get(key) || []).filter((ts) => now - ts < windowMs);
    if (history.length >= maxRequests) {
      return res.status(429).json({
        error: 'Too many requests. Please slow down and try again shortly.',
        code: 'RATE_LIMITED',
      });
    }
    history.push(now);
    rateBuckets.set(key, history);
    next();
  };
}

export const requireAuth = async (req: AuthRequest, res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Unauthorized: Missing authentication token', code: 'UNAUTHORIZED' });
  }

  const token = authHeader.split('Bearer ')[1];
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    const email = decoded.email || `${decoded.uid}@user.local`;
    const profile = await getOrCreateProfile(uidFromToken(decoded.uid), email, decoded.name, decoded.picture);

    if (profile.status === 'suspended') {
      return res.status(403).json({
        error: 'Your account has been suspended by an administrator.',
        code: 'ACCOUNT_SUSPENDED',
      });
    }

    const ctx = await buildAuthContext(profile);

    if (ctx.platform.maintenanceMode && ctx.role.slug !== 'owner' && ctx.role.slug !== 'admin') {
      return res.status(503).json({
        error: 'Platform is currently in maintenance mode.',
        code: 'MAINTENANCE_MODE',
      });
    }

    req.authContext = ctx;
    next();
  } catch (error: any) {
    if (error?.message === 'REGISTRATION_CLOSED') {
      return res.status(403).json({
        error: 'New registrations are currently disabled by the platform owner.',
        code: 'REGISTRATION_CLOSED',
      });
    }
    console.error('Authentication verification failed:', error);
    return res.status(401).json({ error: 'Unauthorized: Invalid or expired token', code: 'INVALID_TOKEN' });
  }
};

function uidFromToken(uid: string): string {
  return String(uid).trim();
}

export const optionalAuth = async (req: AuthRequest, _res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return next();
  }
  const token = authHeader.split('Bearer ')[1];
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    const email = decoded.email || `${decoded.uid}@user.local`;
    const profile = await getOrCreateProfile(decoded.uid, email, decoded.name, decoded.picture);
    if (profile.status === 'active') {
      req.authContext = await buildAuthContext(profile);
    }
  } catch {
    // Public routes gracefully fall back to unauthenticated view
  }
  next();
};

export function requireFeature(featureKey: string, requiredPermission?: string) {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    const ctx = req.authContext;
    if (!ctx) {
      return res.status(401).json({ error: 'Unauthorized', code: 'UNAUTHORIZED' });
    }

    if (ctx.globalFeatures[featureKey] === false) {
      return res.status(403).json({
        error: `This feature (${featureKey}) is currently disabled globally by the platform owner.`,
        code: 'FEATURE_DISABLED_GLOBALLY',
        featureKey,
      });
    }

    if (ctx.features[featureKey] === false) {
      return res.status(403).json({
        error: `You do not have access to this feature (${featureKey}).`,
        code: 'FEATURE_DISABLED_FOR_USER',
        featureKey,
      });
    }

    if (requiredPermission && !ctx.permissions[requiredPermission] && ctx.role.slug !== 'owner') {
      return res.status(403).json({
        error: `Missing required permission (${requiredPermission}).`,
        code: 'PERMISSION_DENIED',
        permission: requiredPermission,
      });
    }

    next();
  };
}

export function requireAdmin(permissionKey?: string) {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    const ctx = req.authContext;
    if (!ctx) {
      return res.status(401).json({ error: 'Unauthorized', code: 'UNAUTHORIZED' });
    }

    const isOwner = ctx.role.slug === 'owner';
    if (isOwner) {
      return next();
    }

    if (!ctx.permissions['admin.access']) {
      return res.status(403).json({
        error: 'Forbidden: Administrative privileges required.',
        code: 'ADMIN_REQUIRED',
      });
    }

    if (permissionKey && !ctx.permissions[permissionKey]) {
      return res.status(403).json({
        error: `Forbidden: Missing administrative permission (${permissionKey}).`,
        code: 'ADMIN_PERMISSION_DENIED',
      });
    }

    next();
  };
}

export function requireOwnerOnly(req: AuthRequest, res: Response, next: NextFunction) {
  const ctx = req.authContext;
  if (!ctx || ctx.role.slug !== 'owner') {
    return res.status(403).json({
      error: 'Forbidden: Only the Platform Owner can perform this action.',
      code: 'OWNER_ONLY',
    });
  }
  next();
}
