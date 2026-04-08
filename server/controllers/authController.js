const User = require('../models/User');
const Wallet = require('../models/Wallet');
const { generateToken } = require('../utils/jwtHelper');

const register = async (req, res) => {
  try {
    const { username, email, password } = req.body;

    if (!username || !email || !password) {
      return res.status(400).json({
        status: 'error',
        message: 'Username, email and password are required.',
      });
    }

    const existingUser = await User.findOne({ $or: [{ email }, { username }] });
    if (existingUser) {
      const field = existingUser.email === email ? 'Email' : 'Username';
      return res.status(400).json({
        status: 'error',
        message: `${field} is already taken.`,
      });
    }

    const user = await User.create({ username, email, password });
    const wallet = await Wallet.create({ user: user._id });
    const token = generateToken(user._id);

    res.status(201).json({
      status: 'success',
      message: 'Account created successfully.',
      token,
      data: {
        user: {
          id: user._id,
          username: user.username,
          email: user.email,
          role: user.role,
        },
        wallet: {
          id: wallet._id,
          balance: wallet.balance,
        },
      },
    });

  } catch (error) {
    if (error.name === 'ValidationError') {
      const messages = Object.values(error.errors).map((e) => e.message);
      return res.status(400).json({ status: 'error', message: messages[0] });
    }
    console.error('Register error:', error);
    res.status(500).json({ status: 'error', message: 'Server error during registration.' });
  }
};

const login = async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({
        status: 'error',
        message: 'Email and password are required.',
      });
    }

    const user = await User.findOne({ email }).select('+password');
    if (!user) {
      return res.status(401).json({ status: 'error', message: 'Invalid email or password.' });
    }

    const isPasswordCorrect = await user.comparePassword(password);
    if (!isPasswordCorrect) {
      return res.status(401).json({ status: 'error', message: 'Invalid email or password.' });
    }

    if (!user.isActive) {
      return res.status(401).json({ status: 'error', message: 'Your account has been deactivated.' });
    }

    const wallet = await Wallet.findOne({ user: user._id });
    const token = generateToken(user._id);

    res.status(200).json({
      status: 'success',
      message: 'Logged in successfully.',
      token,
      data: {
        user: {
          id: user._id,
          username: user.username,
          email: user.email,
          role: user.role,
        },
        wallet: {
          id: wallet._id,
          balance: wallet.balance,
        },
      },
    });

  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ status: 'error', message: 'Server error during login.' });
  }
};

const getMe = async (req, res) => {
  try {
    const wallet = await Wallet.findOne({ user: req.user._id });

    res.status(200).json({
      status: 'success',
      data: {
        user: {
          id: req.user._id,
          username: req.user.username,
          email: req.user.email,
          role: req.user.role,
          createdAt: req.user.createdAt,
        },
        wallet: {
          id: wallet._id,
          balance: wallet.balance,
          lockedBalance: wallet.lockedBalance,
          holdings: wallet.holdings,
        },
      },
    });
  } catch (error) {
    console.error('GetMe error:', error);
    res.status(500).json({ status: 'error', message: 'Server error.' });
  }
};

module.exports = { register, login, getMe };