/**
 * Seeds FICTIONAL demo data. No real people. Safe to run repeatedly: it wipes the
 * collections it owns first.   Usage:  npm run seed   (needs MONGO_URI in .env)
 */
require('dotenv').config();
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const Therapist = require('../src/models/Therapist');
const Availability = require('../src/models/Availability');
const Client = require('../src/models/Client');
const Session = require('../src/models/Session');
const Consent = require('../src/models/Consent');
const Waitlist = require('../src/models/Waitlist');
const Payment = require('../src/models/Payment');
const Package = require('../src/models/Package');
const ClientPackage = require('../src/models/ClientPackage');
const SessionNote = require('../src/models/SessionNote');
const Counter = require('../src/models/Counter');
const WebhookEvent = require('../src/models/WebhookEvent');
const Message = require('../src/models/Message');
const Lead = require('../src/models/Lead');
const Notification = require('../src/models/Notification');
const { ensureDefaultTiers } = require('../src/services/tierConfigService');
const notifications = require('../src/services/notificationService');
const consentConfig = require('../src/config/consent');
const { hashToken } = require('../src/utils/tokens');
const { fromZonedTime } = require('date-fns-tz');

const DEMO_PASSWORD = 'Demo@12345';
// A fixed, obviously-demo intake link so you can try the client intake form: /dr-meera-iyer/intake/<token>
const DEMO_INTAKE_TOKEN = 'demo-intake-token-isha';
const rupees = (n) => n * 100;

const therapists = [
  {
    name: 'Dr. Meera Iyer',
    email: 'meera.demo@unfazed.test',
    slug: 'dr-meera-iyer',
    title: 'Clinical Psychologist',
    tagline: 'Calm, practical support for anxiety and burnout.',
    bio: 'I work with working professionals and students who feel stretched thin. Sessions are structured, warm and focused on skills you can use the same week. I draw on CBT and mindfulness-based approaches.',
    city: 'Bengaluru',
    specializations: ['Anxiety', 'Burnout', 'CBT', 'Work stress'],
    languages: ['English', 'Hindi', 'Tamil'],
    services: [
      { name: 'Introductory call', description: 'A short chat to see if we are a good fit.', durationMinutes: 30, pricePaise: rupees(500) },
      { name: 'Individual therapy session', description: 'One-to-one session, online.', durationMinutes: 60, pricePaise: rupees(1800) },
    ],
    subscriptionTier: 'free',
  },
  {
    name: 'Arjun Nair',
    email: 'arjun.demo@unfazed.test',
    slug: 'arjun-nair',
    title: 'Counselling Psychologist',
    tagline: 'A steady space for relationships and life transitions.',
    bio: 'I support individuals and couples through difficult changes: moving cities, new careers, breakups and family conflict. I listen first and offer practical tools second.',
    city: 'Kochi',
    specializations: ['Relationships', 'Couples counselling', 'Life transitions'],
    languages: ['English', 'Malayalam'],
    services: [
      { name: 'Individual session', description: 'One-to-one counselling.', durationMinutes: 45, pricePaise: rupees(1500) },
      { name: 'Couples session', description: 'For partners attending together.', durationMinutes: 90, pricePaise: rupees(2800) },
    ],
    subscriptionTier: 'pro',
  },
  {
    name: 'Dr. Kabir Sen',
    email: 'kabir.demo@unfazed.test',
    slug: 'dr-kabir-sen',
    title: 'Psychiatrist and Psychotherapist',
    tagline: 'Thoughtful, evidence-based care for mood and sleep.',
    bio: 'I combine talk therapy with medical expertise for people dealing with low mood, sleep problems and long-term stress. This demo account is on the top plan so you can explore every feature.',
    city: 'Kolkata',
    specializations: ['Depression', 'Sleep', 'Anxiety'],
    languages: ['English', 'Bengali', 'Hindi'],
    services: [
      { name: 'Follow-up session', description: 'For existing clients.', durationMinutes: 45, pricePaise: rupees(2000) },
      { name: 'First consultation', description: 'A full first assessment.', durationMinutes: 90, pricePaise: rupees(3500) },
    ],
    subscriptionTier: 'practice',
  },
];

/** Date "n days from today" at HH:mm Asia/Kolkata, as a UTC Date. */
function istAt(plusDays, hhmm) {
  const day = new Date(Date.now() + plusDays * 86400000 + 5.5 * 3600000).toISOString().slice(0, 10);
  return fromZonedTime(`${day}T${hhmm}:00`, 'Asia/Kolkata');
}

async function addSession(therapist, client, service, start, status = 'confirmed') {
  const startAt = start;
  const endAt = new Date(startAt.getTime() + service.durationMinutes * 60000);
  return Session.create({
    therapist: therapist._id, client: client._id,
    service: { serviceId: service._id, name: service.name, durationMinutes: service.durationMinutes, pricePaise: service.pricePaise },
    startAt, endAt, bufferMinutes: 10, clientTimezone: client.timezone, status,
    isActive: status !== 'cancelled',
    lockKeys: Session.buildLockKeys(therapist._id, startAt, endAt, 10),
  });
}

const intakeFor = (concern, city) => ({
  submittedAt: new Date(),
  demographics: { gender: 'Prefer not to say', occupation: 'Software tester', city, emergencyContactName: 'Demo Contact', emergencyContactPhone: '9000000000' },
  presentingConcern: concern,
  history: { previousTherapy: false, medications: 'None', medicalHistory: '', familyHistory: '' },
});

async function seed({ quiet = false } = {}) {
  await Promise.all([Therapist, Availability, Client, Session, Waitlist, Payment, Package, ClientPackage, SessionNote, Counter, WebhookEvent, Message, Lead, Notification].map((m) => m.deleteMany({})));
  await ensureDefaultTiers();
  await Consent.collection.deleteMany({}); // bypasses the append-only guard: seeding only
  await Promise.all([Session.init(), Client.init()]);
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);
  const created = await Therapist.insertMany(therapists.map((t) => ({ ...t, passwordHash })));
  const [meera, arjun, kabir] = created;

  const weekdays = [1, 2, 3, 4, 5].map((dayOfWeek) => ({ dayOfWeek, startTime: '10:00', endTime: '18:00' }));
  await Availability.insertMany([
    { therapist: meera._id, timezone: 'Asia/Kolkata', weeklyTemplate: weekdays, bufferMinutes: 10, slotStepMinutes: 30, minNoticeHours: 4, maxAdvanceDays: 60 },
    { therapist: kabir._id, timezone: 'Asia/Kolkata', weeklyTemplate: weekdays, bufferMinutes: 15, slotStepMinutes: 30, minNoticeHours: 6, maxAdvanceDays: 90 },
    { therapist: arjun._id, timezone: 'Asia/Kolkata', weeklyTemplate: [...weekdays, { dayOfWeek: 6, startTime: '10:00', endTime: '14:00' }], bufferMinutes: 15, slotStepMinutes: 30, minNoticeHours: 12, maxAdvanceDays: 45 },
  ]);

  // Fictional clients for Dr. Meera Iyer
  const people = [
    { name: 'Isha Demo', email: 'isha.demo@example.test', tags: ['new'], intake: false, token: DEMO_INTAKE_TOKEN },
    { name: 'Rohan Sample', email: 'rohan.sample@example.test', tags: ['anxiety', 'work stress'], intake: true, token: 'demo-portal-token-rohan' },
    { name: 'Tara Example', email: 'tara.example@example.test', tags: ['burnout'], intake: true, token: 'demo-portal-token-tara' },
    { name: 'Vikram Placeholder', email: 'vikram.placeholder@example.test', tags: ['anxiety'], intake: true, status: 'inactive' },
    { name: 'Nisha Testcase', email: 'nisha.testcase@example.test', tags: [], intake: true },
  ];
  const clients = [];
  for (const p of people) {
    const c = await Client.create({
      therapist: meera._id, name: p.name, email: p.email, phone: '9000000000', timezone: 'Asia/Kolkata', tags: p.tags, status: p.status || 'active',
      intake: p.intake ? intakeFor('Demo presenting concern for testing purposes only.', 'Bengaluru') : undefined,
      portalTokenHash: hashToken(p.token || `seed-token-${p.email}`),
    });
    if (p.intake) {
      await Consent.create({ therapist: meera._id, client: c._id, type: consentConfig.type, version: consentConfig.version, text: consentConfig.text, accepted: true, acceptedAt: new Date(Date.now() - 20 * 86400000), ipAddress: '127.0.0.1', userAgent: 'seed-script' });
    }
    clients.push(c);
  }
  const [isha, rohan, tara, vikram, nisha] = clients;
  const intro = meera.services[0]; const full = meera.services[1];
  // History across the last ~10 weeks: mostly completed, one no-show, one cancelled.
  const history = [[rohan, -63, 'completed'], [rohan, -56, 'completed'], [rohan, -49, 'completed'], [rohan, -42, 'no_show'], [rohan, -35, 'completed'], [rohan, -28, 'completed'], [rohan, -21, 'completed'], [rohan, -14, 'completed'], [rohan, -7, 'completed'],
    [tara, -60, 'completed'], [tara, -46, 'completed'], [tara, -32, 'completed'], [tara, -18, 'completed'], [tara, -4, 'completed'],
    [vikram, -50, 'completed'], [vikram, -36, 'cancelled'], [nisha, -9, 'completed']];
  const done = [];
  for (const [c, offset, status] of history) {
    done.push([c, await addSession(meera, c, full, istAt(offset, '11:00'), status), status]);
  }
  await addSession(meera, rohan, full, istAt(2, '11:00'));
  await addSession(meera, tara, full, istAt(3, '15:00'));
  await addSession(meera, isha, intro, istAt(4, '10:00'));
  await addSession(meera, nisha, full, istAt(9, '12:00'));

  // Fictional payments for completed sessions (demo gateway ids), 5% platform fee on the Starter tier
  let seq = 0;
  const mkPayment = async (client, description, amountPaise, extra = {}) => {
    seq += 1;
    const fee = Math.round(amountPaise * 0.05);
    return Payment.create({
      therapist: meera._id, client: client._id, purpose: extra.clientPackage ? 'package' : 'session', description, amountPaise,
      platformFeeBps: 500, platformFeePaise: fee, netAmountPaise: amountPaise - fee, gateway: 'demo',
      gatewayOrderId: `order_seed_${seq}`, gatewayTransactionId: `pay_seed_${seq}`, status: 'paid', paidAt: extra.paidAt || new Date(),
      invoiceNumber: `INV-${new Date().getFullYear()}-${String(seq).padStart(4, '0')}`,
      invoice: { legalName: meera.name, gstin: '', address: 'Bengaluru', gstRateBps: 0, taxableValuePaise: amountPaise, gstPaise: 0, clientName: client.name, clientEmail: client.email },
      ...extra,
    });
  };
  for (const [c, sess, status] of done) {
    if (status !== 'completed') continue;
    await mkPayment(c, `${full.name} (${full.durationMinutes} min)`, full.pricePaise, { session: sess._id, paidAt: sess.startAt });
    await Session.updateOne({ _id: sess._id }, { paymentStatus: 'paid' });
  }
  await Counter.updateOne({ _id: `invoice:${meera._id}:${new Date().getFullYear()}` }, { $set: { seq } }, { upsert: true });

  // A 6-session package template, and one already bought by Tara (2 used)
  const tpl = await Package.create({ therapist: meera._id, name: '6-session starter', description: 'Six sessions at a lower rate.', sessionCount: 6, perSessionPricePaise: rupees(1600), validityDays: 90 });
  await Package.create({ therapist: meera._id, name: '12-session plan', sessionCount: 12, perSessionPricePaise: rupees(1500), validityDays: 180 });
  const cp = await ClientPackage.create({ therapist: meera._id, client: tara._id, package: tpl._id, name: tpl.name, sessionsTotal: 6, sessionsUsed: 2, perSessionPricePaise: tpl.perSessionPricePaise, totalPaise: 6 * tpl.perSessionPricePaise, validityDays: 90, status: 'active', activatedAt: new Date(Date.now() - 20 * 86400000), expiresAt: new Date(Date.now() + 70 * 86400000) });
  const pp = await mkPayment(tara, `${tpl.name} (6 sessions)`, 6 * tpl.perSessionPricePaise, { clientPackage: cp._id, paidAt: cp.activatedAt });
  await ClientPackage.updateOne({ _id: cp._id }, { payment: pp._id });
  await Counter.updateOne({ _id: `invoice:${meera._id}:${new Date().getFullYear()}` }, { $set: { seq } });

  // Fictional notes: one private (therapist only), two shared
  await SessionNote.create([
    { therapist: meera._id, client: rohan._id, type: 'private', format: 'soap', title: 'Session notes (private)', contentHtml: '<h3>Subjective</h3><p>Demo text: reports fewer sleep disruptions.</p><h3>Objective</h3><p>Demo text.</p><h3>Assessment</h3><p>Demo text for private clinical impressions. Clients never see this.</p><h3>Plan</h3><p>Continue weekly sessions.</p>' },
    { therapist: meera._id, client: rohan._id, type: 'shared', title: 'Between-session practice', contentHtml: '<p>Try this before our next session:</p><ul><li>Ten minutes of slow breathing each morning</li><li>Write down one worry and one small next step</li></ul>' },
    { therapist: meera._id, client: tara._id, type: 'shared', format: 'dap', title: 'Summary of our last session', contentHtml: '<h3>Data</h3><p>We talked about setting working-hour boundaries.</p><h3>Assessment</h3><p>Good progress.</p><h3>Plan</h3><p>Practise saying no once this week.</p>' },
  ]);

  // A little data for Arjun too
  const dev = await Client.create({ therapist: arjun._id, name: 'Dev Demo', email: 'dev.demo@example.test', timezone: 'Asia/Kolkata', tags: ['couples'], portalTokenHash: hashToken('seed-token-dev'), intake: intakeFor('Demo couple counselling intake.', 'Kochi') });
  await addSession(arjun, dev, arjun.services[0], istAt(-14, '11:00'), 'completed');
  await addSession(arjun, dev, arjun.services[0], istAt(5, '11:00'));


  // ---- Dr. Kabir Sen (top plan): ten weeks of activity so the analytics, including advanced charts, have data ----
  const [followUp, firstVisit] = kabir.services;
  const kNames = ['Aarav Demo', 'Bina Sample', 'Chetan Example', 'Diya Placeholder', 'Esha Testcase', 'Farid Mockup'];
  const kClients = [];
  for (const [i, name] of kNames.entries()) {
    kClients.push(await Client.create({ therapist: kabir._id, name, email: `${name.split(' ')[0].toLowerCase()}.demo@example.test`, phone: '9000000000', timezone: 'Asia/Kolkata', tags: i % 2 ? ['sleep'] : ['mood'], intake: intakeFor('Demo intake for the analytics example.', 'Kolkata'), portalTokenHash: [hashToken(`seed-token-k${i}`)], createdAt: new Date(Date.now() - (75 - i * 9) * 86400000) }));
  }
  let kSeq = 0;
  for (let week = 10; week >= 1; week -= 1) {
    for (const [i, c] of kClients.entries()) {
      if ((week + i) % 3 === 0) continue; // not everyone attends every week
      const svc = week === 10 ? firstVisit : followUp;
      const noShow = (week * 7 + i) % 11 === 0;
      const day = -(week * 7) + (i % 5); // spread across weekdays
      const when = istAt(day, ['10:00', '11:30', '14:00', '15:30', '17:00', '12:30'][i]);
      if (when > new Date()) continue;
      const sess = await addSession(kabir, c, svc, when, noShow ? 'no_show' : 'completed');
      if (!noShow) {
        kSeq += 1;
        await Payment.create({ therapist: kabir._id, client: c._id, purpose: 'session', session: sess._id, description: `${svc.name} (${svc.durationMinutes} min)`, amountPaise: svc.pricePaise, platformFeeBps: 0, platformFeePaise: 0, netAmountPaise: svc.pricePaise, gateway: 'demo', gatewayOrderId: `order_seed_k${kSeq}`, gatewayTransactionId: `pay_seed_k${kSeq}`, status: 'paid', paidAt: when, invoiceNumber: `INV-${new Date().getFullYear()}-${String(kSeq).padStart(4, '0')}`, invoice: { legalName: kabir.name, gstin: '', address: 'Kolkata', gstRateBps: 0, taxableValuePaise: svc.pricePaise, gstPaise: 0, clientName: c.name, clientEmail: c.email } });
        await Session.updateOne({ _id: sess._id }, { paymentStatus: 'paid' });
      }
    }
  }
  await Counter.updateOne({ _id: `invoice:${kabir._id}:${new Date().getFullYear()}` }, { $set: { seq: kSeq } }, { upsert: true });

  // ---- chat, enquiries and notifications for Dr. Meera ----
  const ago = (min) => new Date(Date.now() - min * 60000);
  await Message.create([
    { therapist: meera._id, client: rohan._id, sender: 'client', body: 'Hello Dr. Iyer, can we move our Monday session a little later?', createdAt: ago(240), readAt: ago(200) },
    { therapist: meera._id, client: rohan._id, sender: 'therapist', body: 'Of course. I have a slot at 3 pm on Monday. Does that work?', createdAt: ago(190), readAt: ago(180) },
    { therapist: meera._id, client: rohan._id, sender: 'client', body: 'That works, thank you!', createdAt: ago(30) },
    { therapist: meera._id, client: tara._id, sender: 'client', body: 'I tried the boundary exercise this week. It felt awkward but helpful.', createdAt: ago(600) },
  ]);
  await Lead.create([
    { therapist: meera._id, source: 'profile', name: 'Anika Enquiry', email: 'anika.enquiry@example.test', message: 'Do you see clients on weekends? I work long hours.', status: 'new', assignedAt: ago(300) },
    { therapist: arjun._id, source: 'platform', name: 'Manoj Enquiry', email: 'manoj.enquiry@example.test', concern: 'Relationships', language: 'English', status: 'new', assignedAt: ago(500) },
  ]);
  // Real notifications for the upcoming sessions, produced by the notification service itself (logged, not delivered)
  for (const sess of await Session.find({ therapist: meera._id, status: 'confirmed', startAt: { $gt: new Date() } })) notifications.notify('booking.confirmed', { sessionId: String(sess._id) });
  await notifications.idle();

  if (!quiet) {
    console.log('Payments run in demo mode until Razorpay test keys are set in .env');
    console.log(`Seeded ${therapists.length} demo therapists. Password for all: ${DEMO_PASSWORD}`);
    therapists.forEach((t) => console.log(`  ${t.email}  ->  /${t.slug}  (${t.subscriptionTier} plan)`));
    console.log(`Demo intake link: /dr-meera-iyer/intake/${DEMO_INTAKE_TOKEN}`);
    console.log('Demo client pages: /dr-meera-iyer/portal/demo-portal-token-tara  and  /dr-meera-iyer/portal/demo-portal-token-rohan');
  }
}

module.exports = { seed, DEMO_PASSWORD, DEMO_INTAKE_TOKEN };

if (require.main === module) {
  (async () => {
    if (!process.env.MONGO_URI) {
      console.error('Set MONGO_URI in .env first. (With no MONGO_URI the server seeds its temporary DB automatically.)');
      process.exit(1);
    }
    await mongoose.connect(process.env.MONGO_URI);
    await seed();
    await mongoose.disconnect();
  })().catch((e) => { console.error(e); process.exit(1); });
}
