(function () {
  "use strict";

  const STORAGE_KEY = "ethicsQuizQuestions_v1";
  const BLANK_TOKEN = "___";

  /** @type {Array<{category:string, sub:string, text:string, answers:string[]}>} */
  let questions = loadQuestions();
  saveQuestions();

  // ---- quiz state ----
  let currentCategory = "__ALL__";
  let order = [];        // indices into `questions` (filtered pool for current category)
  let pointer = 0;        // position within `order`
  let score = 0;
  let attempted = 0;
  let checked = false;    // has the current question been checked/revealed already

  // ---------------- storage ----------------
  function questionKey(q) {
    return `${q.category}||${q.sub || ""}||${q.text}`;
  }

  function loadQuestions() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length) {
          // Merge in any newly shipped default questions (e.g. from added notes)
          // that aren't present yet, without touching the user's own edits/additions.
          const existingKeys = new Set(parsed.map(questionKey));
          const newOnes = DEFAULT_QUESTIONS.filter((q) => !existingKeys.has(questionKey(q))).map(cloneQ);
          return parsed.concat(newOnes);
        }
      }
    } catch (e) { /* ignore corrupt storage */ }
    return DEFAULT_QUESTIONS.map(cloneQ);
  }

  function cloneQ(q) {
    return { category: q.category, sub: q.sub || "", text: q.text, answers: q.answers.slice() };
  }

  function saveQuestions() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(questions));
  }

  // ---------------- helpers ----------------
  function countBlanks(text) {
    return text.split(BLANK_TOKEN).length - 1;
  }

  function normalize(str) {
    return (str || "").toString().trim().toLowerCase().replace(/\s+/g, "");
  }

  function isCorrectAnswer(userInput, answerField) {
    const options = answerField.split("/").map(normalize).filter(Boolean);
    return options.includes(normalize(userInput));
  }

  function firstAnswerDisplay(answerField) {
    return answerField.split("/")[0].trim();
  }

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function getCategories() {
    const set = new Set(questions.map((q) => q.category));
    return Array.from(set);
  }

  function filteredIndices(category) {
    const idxs = [];
    questions.forEach((q, i) => {
      if (category === "__ALL__" || q.category === category) idxs.push(i);
    });
    return idxs;
  }

  // ---------------- DOM refs ----------------
  const categorySelect = document.getElementById("category-select");
  const shuffleBtn = document.getElementById("shuffle-btn");
  const restartBtn = document.getElementById("restart-btn");
  const progressFill = document.getElementById("progress-fill");
  const progressText = document.getElementById("progress-text");
  const scoreText = document.getElementById("score-text");
  const quizCard = document.getElementById("quiz-card");
  const qCategoryEl = document.getElementById("q-category");
  const qSubEl = document.getElementById("q-sub");
  const qTextEl = document.getElementById("q-text");
  const blanksWrap = document.getElementById("blanks-wrap");
  const checkBtn = document.getElementById("check-btn");
  const revealBtn = document.getElementById("reveal-btn");
  const nextBtn = document.getElementById("next-btn");
  const feedbackEl = document.getElementById("feedback");
  const emptyState = document.getElementById("empty-state");
  const doneState = document.getElementById("done-state");
  const doneSummary = document.getElementById("done-summary");
  const doneRestartBtn = document.getElementById("done-restart-btn");

  // ---------------- rendering: category select ----------------
  function renderCategoryOptions() {
    const prev = categorySelect.value || currentCategory;
    categorySelect.innerHTML = "";
    const allOpt = document.createElement("option");
    allOpt.value = "__ALL__";
    allOpt.textContent = `전체 (${questions.length})`;
    categorySelect.appendChild(allOpt);
    getCategories().forEach((cat) => {
      const count = questions.filter((q) => q.category === cat).length;
      const opt = document.createElement("option");
      opt.value = cat;
      opt.textContent = `${cat} (${count})`;
      categorySelect.appendChild(opt);
    });
    if (Array.from(categorySelect.options).some((o) => o.value === prev)) {
      categorySelect.value = prev;
    } else {
      categorySelect.value = "__ALL__";
    }
    currentCategory = categorySelect.value;
  }

  // ---------------- quiz flow ----------------
  function startQuiz(resetScore) {
    order = shuffle(filteredIndices(currentCategory));
    pointer = 0;
    if (resetScore) {
      score = 0;
      attempted = 0;
    }
    doneState.hidden = true;
    if (!order.length) {
      quizCard.hidden = true;
      emptyState.hidden = false;
      updateProgress();
      return;
    }
    emptyState.hidden = true;
    quizCard.hidden = false;
    renderQuestion();
  }

  function updateProgress() {
    const total = order.length;
    const doneCount = Math.min(pointer, total);
    progressFill.style.width = total ? `${(doneCount / total) * 100}%` : "0%";
    progressText.textContent = `${doneCount} / ${total}`;
    scoreText.textContent = `정답 ${score} / ${attempted}`;
  }

  function renderQuestion() {
    checked = false;
    feedbackEl.textContent = "";
    feedbackEl.className = "feedback";
    nextBtn.disabled = true;
    checkBtn.disabled = false;
    revealBtn.disabled = false;

    if (pointer >= order.length) {
      quizCard.hidden = true;
      doneState.hidden = false;
      doneSummary.textContent = `총 ${attempted}문제 중 ${score}문제를 맞혔습니다.`;
      updateProgress();
      return;
    }

    const q = questions[order[pointer]];
    qCategoryEl.textContent = q.category;
    qSubEl.textContent = q.sub || "";
    qSubEl.style.display = q.sub ? "inline-block" : "none";

    const parts = q.text.split(BLANK_TOKEN);
    qTextEl.innerHTML = "";
    blanksWrap.innerHTML = "";

    const inputs = [];
    parts.forEach((part, i) => {
      qTextEl.appendChild(document.createTextNode(part));
      if (i < parts.length - 1) {
        const input = document.createElement("input");
        input.type = "text";
        input.className = "blank-input";
        input.setAttribute("data-index", String(i));
        input.setAttribute("autocomplete", "off");
        input.placeholder = `빈칸 ${i + 1}`;
        input.addEventListener("keydown", (e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            if (!checked) checkAnswer();
            else if (!nextBtn.disabled) goNext();
          }
        });
        qTextEl.appendChild(input);
        inputs.push(input);
      }
    });

    if (inputs.length) inputs[0].focus();
    updateProgress();
  }

  function checkAnswer() {
    if (checked) return;
    const q = questions[order[pointer]];
    const inputs = Array.from(qTextEl.querySelectorAll(".blank-input"));
    let allCorrect = true;

    inputs.forEach((input, i) => {
      const answerField = q.answers[i] || "";
      const ok = isCorrectAnswer(input.value, answerField);
      input.classList.remove("correct", "incorrect");
      input.classList.add(ok ? "correct" : "incorrect");
      input.disabled = true;
      if (!ok) allCorrect = false;
    });

    attempted++;
    if (allCorrect) score++;

    showFeedback(allCorrect, q);
    finishTurn();
  }

  function revealAnswer() {
    if (checked) return;
    const q = questions[order[pointer]];
    const inputs = Array.from(qTextEl.querySelectorAll(".blank-input"));
    inputs.forEach((input, i) => {
      input.value = firstAnswerDisplay(q.answers[i] || "");
      input.classList.remove("correct", "incorrect");
      input.classList.add("revealed");
      input.disabled = true;
    });
    attempted++;
    feedbackEl.textContent = "👀 정답을 확인했습니다.";
    feedbackEl.className = "feedback feedback-neutral";
    finishTurn();
  }

  function showFeedback(allCorrect, q) {
    if (allCorrect) {
      feedbackEl.textContent = "✅ 정답입니다!";
      feedbackEl.className = "feedback feedback-correct";
    } else {
      const correctAnswers = q.answers.map(firstAnswerDisplay).join(", ");
      feedbackEl.textContent = `❌ 오답입니다. 정답: ${correctAnswers}`;
      feedbackEl.className = "feedback feedback-incorrect";
    }
  }

  function finishTurn() {
    checked = true;
    checkBtn.disabled = true;
    revealBtn.disabled = true;
    nextBtn.disabled = false;
    updateProgress();
  }

  function goNext() {
    pointer++;
    renderQuestion();
  }

  // ---------------- event wiring: quiz ----------------
  categorySelect.addEventListener("change", () => {
    currentCategory = categorySelect.value;
    startQuiz(true);
  });
  shuffleBtn.addEventListener("click", () => startQuiz(false));
  restartBtn.addEventListener("click", () => startQuiz(true));
  doneRestartBtn.addEventListener("click", () => startQuiz(true));
  checkBtn.addEventListener("click", checkAnswer);
  revealBtn.addEventListener("click", revealAnswer);
  nextBtn.addEventListener("click", goNext);

  // ---------------- tabs ----------------
  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
      document.querySelectorAll(".tab-panel").forEach((p) => p.classList.remove("active"));
      btn.classList.add("active");
      document.getElementById(`tab-${btn.dataset.tab}`).classList.add("active");
      if (btn.dataset.tab === "manage") renderQuestionList();
    });
  });

  // ---------------- manage: bulk add ----------------
  const bulkInput = document.getElementById("bulk-input");
  const bulkAddBtn = document.getElementById("bulk-add-btn");
  const bulkClearBtn = document.getElementById("bulk-clear-btn");
  const bulkFeedback = document.getElementById("bulk-feedback");

  function parseBulkLine(line) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) return null;
    const segments = trimmed.split("|").map((s) => s.trim());
    let category, sub, text, answersRaw;
    if (segments.length >= 4) {
      [category, sub, text, answersRaw] = segments;
    } else if (segments.length === 3) {
      [category, text, answersRaw] = segments;
      sub = "";
    } else {
      throw new Error(`형식 오류: "${line}"`);
    }
    if (!category || !text || !answersRaw) {
      throw new Error(`필수 항목 누락: "${line}"`);
    }
    const answers = answersRaw.split(";").map((a) => a.trim()).filter(Boolean);
    const blanks = countBlanks(text);
    if (blanks === 0) {
      throw new Error(`빈칸(___)이 없습니다: "${line}"`);
    }
    if (blanks !== answers.length) {
      throw new Error(`빈칸 개수(${blanks})와 정답 개수(${answers.length})가 다릅니다: "${line}"`);
    }
    return { category, sub, text, answers };
  }

  bulkAddBtn.addEventListener("click", () => {
    const lines = bulkInput.value.split("\n");
    const added = [];
    const errors = [];
    lines.forEach((line, idx) => {
      if (!line.trim()) return;
      try {
        const q = parseBulkLine(line);
        if (q) added.push(q);
      } catch (e) {
        errors.push(`줄 ${idx + 1}: ${e.message}`);
      }
    });

    if (added.length) {
      questions.push(...added);
      saveQuestions();
      renderCategoryOptions();
      renderQuestionList();
    }

    if (errors.length) {
      bulkFeedback.className = "feedback feedback-incorrect";
      bulkFeedback.innerHTML = `${added.length}개 추가됨. 오류 ${errors.length}건:<br>` + errors.join("<br>");
    } else if (added.length) {
      bulkFeedback.className = "feedback feedback-correct";
      bulkFeedback.textContent = `✅ ${added.length}개 문제를 추가했습니다.`;
      bulkInput.value = "";
    } else {
      bulkFeedback.className = "feedback feedback-neutral";
      bulkFeedback.textContent = "입력된 내용이 없습니다.";
    }
  });

  bulkClearBtn.addEventListener("click", () => {
    bulkInput.value = "";
    bulkFeedback.textContent = "";
    bulkFeedback.className = "feedback";
  });

  // ---------------- manage: single add ----------------
  const singleCategory = document.getElementById("single-category");
  const singleSub = document.getElementById("single-sub");
  const singleText = document.getElementById("single-text");
  const singleAnswer = document.getElementById("single-answer");
  const singleAddBtn = document.getElementById("single-add-btn");

  singleAddBtn.addEventListener("click", () => {
    const category = singleCategory.value.trim();
    const sub = singleSub.value.trim();
    const text = singleText.value.trim();
    const answersRaw = singleAnswer.value.trim();

    if (!category || !text || !answersRaw) {
      alert("단원, 문제 문장, 정답을 모두 입력해주세요.");
      return;
    }
    const answers = answersRaw.split(";").map((a) => a.trim()).filter(Boolean);
    const blanks = countBlanks(text);
    if (blanks === 0) {
      alert("문제 문장에 빈칸(___)을 하나 이상 넣어주세요.");
      return;
    }
    if (blanks !== answers.length) {
      alert(`빈칸 개수(${blanks})와 정답 개수(${answers.length})가 일치해야 합니다.`);
      return;
    }

    questions.push({ category, sub, text, answers });
    saveQuestions();
    renderCategoryOptions();
    renderQuestionList();

    singleCategory.value = "";
    singleSub.value = "";
    singleText.value = "";
    singleAnswer.value = "";
  });

  // ---------------- manage: list / delete / export / reset ----------------
  const questionListEl = document.getElementById("question-list");
  const qCountEl = document.getElementById("q-count");
  const exportBtn = document.getElementById("export-btn");
  const resetBtn = document.getElementById("reset-btn");

  function renderQuestionList() {
    qCountEl.textContent = String(questions.length);
    questionListEl.innerHTML = "";
    questions.forEach((q, i) => {
      const item = document.createElement("div");
      item.className = "question-item";
      const answersDisplay = q.answers.map((a, idx) => `빈칸${idx + 1}: ${a}`).join(" / ");
      item.innerHTML = `
        <div class="question-item-main">
          <span class="badge">${escapeHtml(q.category)}</span>
          ${q.sub ? `<span class="badge badge-sub">${escapeHtml(q.sub)}</span>` : ""}
          <p class="question-item-text">${escapeHtml(q.text)}</p>
          <p class="question-item-answers">${escapeHtml(answersDisplay)}</p>
        </div>
        <button class="delete-btn" data-idx="${i}">삭제</button>
      `;
      questionListEl.appendChild(item);
    });

    questionListEl.querySelectorAll(".delete-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.dataset.idx);
        questions.splice(idx, 1);
        saveQuestions();
        renderCategoryOptions();
        renderQuestionList();
      });
    });
  }

  function escapeHtml(str) {
    const div = document.createElement("div");
    div.textContent = str;
    return div.innerHTML;
  }

  exportBtn.addEventListener("click", () => {
    const lines = questions.map(
      (q) => `${q.category} | ${q.sub || ""} | ${q.text} | ${q.answers.join(";")}`
    );
    const text = lines.join("\n");
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(
        () => alert("클립보드에 복사했습니다."),
        () => window.prompt("아래 내용을 복사하세요:", text)
      );
    } else {
      window.prompt("아래 내용을 복사하세요:", text);
    }
  });

  resetBtn.addEventListener("click", () => {
    if (!confirm("모든 문제를 기본값으로 되돌립니다. 직접 추가한 문제는 사라집니다. 계속할까요?")) return;
    questions = DEFAULT_QUESTIONS.map(cloneQ);
    saveQuestions();
    renderCategoryOptions();
    renderQuestionList();
    startQuiz(true);
  });

  // ---------------- init ----------------
  renderCategoryOptions();
  renderQuestionList();
  startQuiz(true);
})();
