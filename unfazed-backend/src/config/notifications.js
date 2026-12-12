// Timing rules for automatic notifications. Change here, not inside the service.
module.exports = {
  reminderHoursBefore: 24,        // reminder goes out this long before a session
  followUpDelayMinutes: 60,       // post-session follow-up goes out this long after the session ends
  chatEmailThrottleMinutes: 30,   // at most one "new message" email per conversation in this time
  workerIntervalMs: 60 * 1000,    // how often the worker looks for due reminders
};
