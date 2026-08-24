require('dotenv').config();
const { Command } = require('commander');
const readline = require('readline');
const path = require('path');

const { ingestPdf } = require('./ingest/pdf');
const { ingestPptx } = require('./ingest/pptx');
const { extractConcept, generateQuestion } = require('./services/gemini');
const {
  saveMaterial,
  saveConcept,
  saveQuestion,
  logAnswer,
  getQuestionsForMaterial,
  getWeakConcepts,
} = require('./db/queries');

const program = new Command();

function findMediaContent(mediaMap, fileName) {
  const key = Object.keys(mediaMap).find((k) => k.endsWith(fileName));
  return key ? mediaMap[key] : null;
}

function ask(question) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer);
    });
  });
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function learnCommand(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const fileName = path.basename(filePath);

  console.log(`Ingesting ${fileName}...`);

  let units = [];
  let fileType = '';

  if (ext === '.pdf') {
    const result = await ingestPdf(filePath);
    fileType = 'pdf';
    units = result.pages.map((p) => ({ location: `page ${p.pageNumber}`, text: p.text, images: [] }));
  } else if (ext === '.pptx') {
    const result = await ingestPptx(filePath);
    fileType = 'pptx';
    units = result.slides.map((s) => ({
      location: `slide ${s.slideNumber}`,
      text: s.text,
      images: s.mediaNames.map((name) => findMediaContent(result.media, name)).filter(Boolean),
    }));
  } else {
    console.log('Unsupported file type. Use .pdf or .pptx');
    return;
  }

  const materialId = saveMaterial({ fileName, fileType });
  console.log(`Found ${units.length} units to process.\n`);

  let conceptCount = 0;

  for (const unit of units) {
    if (!unit.text && unit.images.length === 0) {
      continue;
    }

    let extraction;
    try {
      extraction = await extractConcept({ text: unit.text, images: unit.images });
    } catch (err) {
      if (err.status === 429) {
        console.log(`\nRate limit reached after processing ${conceptCount} concepts.`);
        console.log('What was already processed is saved. Run again later to continue.');
        break;
      }
      console.log(`${unit.location}: skipped due to an error, ${err.message}`);
      continue;
    }

    if (extraction.concept.toLowerCase().includes('insufficient content')) {
      console.log(`${unit.location}: skipped, insufficient content`);
      continue;
    }

    const conceptId = saveConcept({
      materialId,
      sourceLocation: unit.location,
      conceptText: extraction.concept,
      confidence: extraction.confidence,
    });

    await delay(3000);

    let q;
    try {
      q = await generateQuestion({ concept: extraction.concept });
    } catch (err) {
      if (err.status === 429) {
        console.log(`\nRate limit reached after processing ${conceptCount} concepts.`);
        console.log('What was already processed is saved. Run again later to continue.');
        break;
      }
      console.log(`${unit.location}: question generation failed, ${err.message}`);
      continue;
    }

    if (q.question && q.answer) {
      saveQuestion({
        conceptId,
        questionText: q.question,
        answerText: q.answer,
        questionType: q.type,
      });
      conceptCount++;
      console.log(`${unit.location}: extracted concept, question generated (confidence: ${extraction.confidence})`);
    }

    await delay(3000);
  }

  console.log(`\nDone. ${conceptCount} concepts with questions saved for material id ${materialId}.`);
  console.log(`Run "node src/cli.js quiz --material ${materialId}" to start a quiz.`);
}

async function quizCommand(materialId, count) {
  const weakConcepts = getWeakConcepts(materialId, count);

  if (weakConcepts.length === 0) {
    console.log('No concepts found for this material. Run "learn" first.');
    return;
  }

  console.log(`Starting quiz, ${weakConcepts.length} questions.\n`);

  let correctCount = 0;

  for (const weak of weakConcepts) {
    const questions = getQuestionsForMaterial(materialId).filter((q) => q.concept_id === weak.concept_id);
    if (questions.length === 0) continue;

    const q = questions[0];
    console.log(`\nQuestion: ${q.question_text}`);
    const userAnswer = await ask('Your answer: ');

    console.log(`Correct answer: ${q.answer_text}`);
    const selfGrade = await ask('Did you get it right? (y/n): ');
    const wasCorrect = selfGrade.trim().toLowerCase() === 'y';

    logAnswer({ questionId: q.id, conceptId: q.concept_id, wasCorrect });
    if (wasCorrect) correctCount++;
  }

  console.log(`\nSession complete. ${correctCount}/${weakConcepts.length} correct.`);
}

program
  .command('learn <filePath>')
  .description('Ingest a study material file and generate questions')
  .action(learnCommand);

program
  .command('quiz')
  .description('Start a quiz session for a material')
  .requiredOption('--material <id>', 'material id')
  .option('--count <n>', 'number of questions', '5')
  .action((options) => quizCommand(options.material, parseInt(options.count, 10)));

program.parse();