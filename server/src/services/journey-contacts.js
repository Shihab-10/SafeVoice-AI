export function findSelectableJourneyContact(database, userId, contactId) {
  if (!database || !userId || !contactId) return null;

  return database.prepare(`
    SELECT id, consent_status
    FROM trusted_contacts
    WHERE id = ?
      AND owner_user_id = ?
      AND consent_status IN ('accepted', 'pending')
  `).get(contactId, userId) || null;
}