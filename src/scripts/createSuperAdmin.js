require('dotenv').config();
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const User = require('../models/User');

async function run() {
  try {
    await mongoose.connect(process.env.MONGODB_URI);

    console.log('✅ Mongo connected');

    const email = 'autawaziridelivery@gmail.com';
    const password = '@Waziri12';

    const existing = await User.findOne({ email });

    if (existing) {
      console.log('⚠️ Super admin already exists');
      process.exit();
    }

    const hashed = await bcrypt.hash(password, 10);

    await User.create({
      email,
      password: hashed,
      role: 'super_admin',
    });

    console.log('✅ SUPER ADMIN CREATED');
    console.log('Email:', email);
    console.log('Password:', password);

    process.exit();
  } catch (err) {
    console.error(err);
    process.exit(1);
  }
}

run();