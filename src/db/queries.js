const db = require('./db');

function saveMaterial({ fileName, fileType, subject }) {
  const stmt = db.prepare('INSERT INTO materials (file_name, file_type, subject) VALUES (?, ?, ?)');
  const result = stmt.run(fileName, fileType, subject || null);
  return result.lastInsertRowid;
}

function saveConcept({ materialId, sourceLocation, conceptText, confidence }) {
  const stmt = db.prepare(`
    INSERT INTO concepts (material_id, source_location, concept_text, confidence)
    VALUES (?, ?, ?, ?)
  `);
  const result = stmt.run(materialId, sourceLocation, conceptText, confidence);
  return result.lastInsertRowid;
}

function saveQuestion({ conceptId, questionText, answerText, questionType }) {
  const stmt = db.prepare(`
    INSERT INTO questions (concept_id, question_text, answer_text, question_type)
    VALUES (?, ?, ?, ?)
  `);
  const result = stmt.run(conceptId, questionText, answerText, questionType);
  return result.lastInsertRowid;
}

function logAnswer({ questionId, conceptId, wasCorrect }) {
  const stmt = db.prepare(`
    INSERT INTO answer_history (question_id, concept_id, was_correct)
    VALUES (?, ?, ?)
  `);
  stmt.run(questionId, conceptId, wasCorrect ? 1 : 0);
}

function getQuestionsForMaterial(materialId) {
  return db.prepare(`
    SELECT q.* FROM questions q
    JOIN concepts c ON q.concept_id = c.id
    WHERE c.material_id = ?
  `).all(materialId);
}

function getWeakConcepts(materialId, limit = 5) {
  return db.prepare(`
    SELECT
      c.id as concept_id,
      c.concept_text,
      COUNT(ah.id) as total_attempts,
      SUM(CASE WHEN ah.was_correct = 0 THEN 1 ELSE 0 END) as wrong_count,
      CAST(SUM(CASE WHEN ah.was_correct = 0 THEN 1 ELSE 0 END) AS FLOAT) / COUNT(ah.id) as wrong_ratio
    FROM concepts c
    LEFT JOIN answer_history ah ON ah.concept_id = c.id
    WHERE c.material_id = ?
    GROUP BY c.id
    ORDER BY
      CASE WHEN COUNT(ah.id) = 0 THEN 1 ELSE 0 END,
      wrong_ratio DESC
    LIMIT ?
  `).all(materialId, limit);
}

module.exports = {
  saveMaterial,
  saveConcept,
  saveQuestion,
  logAnswer,
  getQuestionsForMaterial,
  getWeakConcepts,
};