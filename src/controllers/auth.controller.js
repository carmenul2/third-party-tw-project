import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { User } from '../models/index.js';

function sanitizeUser(user) {
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    role: user.role,
    createdAt: user.createdAt,
  };
}

function signToken(user) {
  return jwt.sign(
    { sub: user.id, email: user.email, role: user.role },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || '8h' }
  );
}

export async function register(req, res) {
  const { email, password, fullName } = req.body ?? {};

  if (!email || !password || !fullName) {
    return res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Câmpurile email, password și fullName sunt obligatorii.',
      },
    });
  }

  if (String(password).length < 6) {
    return res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Parola trebuie să aibă cel puțin 6 caractere.',
      },
    });
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const user = await User.create({
    email: String(email).trim().toLowerCase(),
    passwordHash,
    fullName: String(fullName).trim(),
    role: 'inspector', // rolul implicit; nimeni nu își poate da singur admin
  });

  const token = signToken(user);
  return res.status(201).json({ token, user: sanitizeUser(user) });
}

export async function login(req, res) {
  const { email, password } = req.body ?? {};

  if (!email || !password) {
    return res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Câmpurile email și password sunt obligatorii.',
      },
    });
  }

  const user = await User.findOne({
    where: { email: String(email).trim().toLowerCase() },
  });

  if (!user) {
    return res.status(401).json({
      error: { code: 'INVALID_CREDENTIALS', message: 'Email sau parolă incorecte.' },
    });
  }

  const isMatch = await bcrypt.compare(password, user.passwordHash);
  if (!isMatch) {
    return res.status(401).json({
      error: { code: 'INVALID_CREDENTIALS', message: 'Email sau parolă incorecte.' },
    });
  }

  const token = signToken(user);
  return res.json({ token, user: sanitizeUser(user) });
}

export async function me(req, res) {
  const user = await User.findByPk(req.user.id);
  if (!user) {
    return res.status(404).json({
      error: { code: 'NOT_FOUND', message: 'Utilizatorul nu a fost găsit.' },
    });
  }
  return res.json({ user: sanitizeUser(user) });
}