const { verifyToken } = require('../utils/jwtHelper');
const User = require('../models/User');

const protect = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ status: 'error', message: 'Access denied. No token provided.' });
    }
    const token = authHeader.split(' ')[1];
    const decoded = verifyToken(token);
    const user = await User.findById(decoded.id).select('-password');
    if (!user) {
      return res.status(401).json({ status: 'error', message: 'User no longer exists.' });
    }
    if (!user.isActive) {
      return res.status(401).json({ status: 'error', message: 'Account deactivated.' });
    }
    req.user = user;
    next();
  } catch (error) {
    if (error.name === 'JsonWebTokenError')
      return res.status(401).json({ status: 'error', message: 'Invalid token.' });
    if (error.name === 'TokenExpiredError')
      return res.status(401).json({ status: 'error', message: 'Token expired. Please login again.' });
    return res.status(500).json({ status: 'error', message: 'Authentication error.' });
  }
};

const restrictTo = (...roles) => {
  return (req, res, next) => {
    if (!roles.includes(req.user.role))
      return res.status(403).json({ status: 'error', message: 'Permission denied.' });
    next();
  };
};

module.exports = { protect, restrictTo };