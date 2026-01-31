document.addEventListener('DOMContentLoaded', () => {
  // --- Elements ---
  const prInput = document.getElementById('pr-url');
  const analyzeBtn = document.getElementById('analyze-btn');
  const settingsBtn = document.getElementById('settings-btn');
  const settingsModal = document.getElementById('settings-modal');
  const apiKeyInput = document.getElementById('api-key');
  const saveKeyBtn = document.getElementById('save-key');
  const loadingSection = document.getElementById('loading');
  const resultsSection = document.getElementById('results');
  const loadingText = document.getElementById('loading-text');
  const statusSpan = document.getElementById('system-status');
  const errorConsole = document.getElementById('error-console');
  const errorText = document.getElementById('error-text');

  // --- State ---
  let GEMINI_API_KEY = localStorage.getItem('GEMINI_API_KEY') || '';

  // --- Init ---
  if (GEMINI_API_KEY) apiKeyInput.value = GEMINI_API_KEY;

  // Check URL for auto-start
  const path = window.location.pathname.substring(1) + window.location.search;
  if (path.includes('github.com')) {
    const potentialUrl = path.startsWith('http') ? path : 'https://' + path;
    prInput.value = potentialUrl;
    setTimeout(() => startAnalysis(), 500);
  }

  // --- Event Listeners ---
  settingsBtn.addEventListener('click', () => settingsModal.showModal());

  saveKeyBtn.addEventListener('click', (e) => {
    e.preventDefault();
    GEMINI_API_KEY = apiKeyInput.value.trim();
    localStorage.setItem('GEMINI_API_KEY', GEMINI_API_KEY);
    settingsModal.close();
  });

  // Close modal if clicking outside
  settingsModal.addEventListener('click', (e) => {
    const rect = settingsModal.getBoundingClientRect();
    if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom) {
      settingsModal.close();
    }
  });

  analyzeBtn.addEventListener('click', startAnalysis);

  function showError(statusTitle, message) {
    // Update Status Header
    statusSpan.textContent = statusTitle;
    statusSpan.style.color = "var(--danger)";
    statusSpan.classList.remove('status-judgmental');

    // Show Console
    errorConsole.classList.remove('hidden');
    errorText.innerText = message;

    // Hide other sections
    loadingSection.classList.add('hidden');
    resultsSection.classList.add('hidden');

    // Shake animation
    errorConsole.style.animation = 'none';
    errorConsole.offsetHeight; /* trigger reflow */
    errorConsole.style.animation = 'shake 0.4s ease-in-out';
  }

  async function startAnalysis() {
    const url = prInput.value.trim();

    // Hide previous errors
    errorConsole.classList.add('hidden');

    // --- 1. EMPTY CHECK ---
    if (!url) {
      return showError("INPUT VOID", "I can't analyze nothingness.\nIt has zero vibes.");
    }

    // --- 2. NOT A URL ---
    if (!url.includes('.') || (!url.startsWith('http') && !url.startsWith('www'))) {
      return showError("SYNTAX ERROR", "That looks like random text, not a URL.\nAre you trying to SQL inject me?");
    }

    // --- 3. NOT GITHUB ---
    if (!url.includes('github.com')) {
      return showError("WRONG PROTOCOL", "I only work with GitHub.\nGitLab vibes are too depressing, and Bitbucket doesn't exist.");
    }

    // --- 4. GITHUB BUT NOT A PR ---
    if (!url.includes('/pull/')) {
      if (url.includes('/issues/')) {
        return showError("WRONG OBJECT", "That is an Issue ticket.\nI judge code, not people complaining about bugs.");
      }
      if (url.includes('/blob/') || url.includes('/tree/')) {
        return showError("SCOPE TOO BROAD", "That is a specific file or tree.\nI need a Pull Request URL to judge the *changes*.");
      }
      return showError("TARGET UNDEFINED", "That looks like a repository homepage.\nI can't judge an entire repo at once, I'm not a God.\n\nPlease link a specific Pull Request.");
    }

    // --- 5. CHECK API KEY ---
    if (!GEMINI_API_KEY) {
      statusSpan.textContent = "MISSING KEY";
      statusSpan.style.color = "var(--warning)";
      // For this one, we might want to open the modal instead?
      // But let's keep the error consistent for now.
      return showError("NO CREDENTIALS", "You need a Gemini API Key to power the vibes.\nClick the Gear ⚙️ icon top right.");
    }

    // --- 6. REGEX PARSE ---
    const regex = /github\.com\/([^\/]+)\/([^\/]+)\/pull\/(\d+)/;
    const match = url.match(regex);

    if (!match) {
      return showError("PARSING FAILURE", "The URL contains '/pull/' but still looks weird.\nFormat required: github.com/user/repo/pull/123");
    }

    const [_, owner, repo, pullNumber] = match;

    // --- START ---
    document.body.className = '';
    statusSpan.textContent = "INITIALIZING SCAN";
    statusSpan.classList.remove('status-judgmental');
    statusSpan.style.color = "#ffcc00";

    loadingSection.classList.remove('hidden');
    resultsSection.classList.add('hidden');
    loadingText.textContent = "ESTABLISHING UPLINK...";

    try {
      await delay(800);
      loadingText.textContent = "SCRAPING GITHUB REPO...";

      const prData = await fetchGitHubData(owner, repo, pullNumber);

      loadingText.textContent = "EXTRACTING SPIRITUAL DEBT...";
      await delay(600);

      loadingText.textContent = "CALCULATING VIBE METRICS...";
      const heuristicData = analyzeHeuristics(prData);

      loadingText.textContent = "CONSULTING THE ORACLE...";
      const aiVerdict = await callGemini(prData, heuristicData);

      renderResults(heuristicData, aiVerdict);

    } catch (error) {
      console.error("Analysis Failed:", error);

      if (error.message === 'REPO_IS_PRIVATE') {
        // Private Repo Roast
        loadingSection.classList.add('hidden');
        statusSpan.textContent = "ACCESS DENIED";
        statusSpan.style.color = "var(--danger)";
        resultsSection.classList.remove('hidden');

        document.body.className = 'theme-danger';
        document.getElementById('verdict-title').innerText = "SECURITY BREACH";
        document.getElementById('verdict-title').style.color = "#ff003c";

        document.getElementById('ai-explanation').innerText =
          "ERROR 404: TARGET IS CLASSIFIED.\n\n" +
          "Nice try. This repository is private.\n" +
          "I cannot judge what I cannot see (without a GitHub Token).";

        document.getElementById('score-val').innerText = "NULL";
        document.getElementById('confidence-val').innerText = "100%";
        document.getElementById('files-val').innerText = "0";

        document.getElementById('heuristics-list').innerHTML =
          "<li>Attempted unauthorized access</li><li>Firewall detected</li>";

        setTimeout(() => { document.getElementById('vibe-meter-fill').style.width = "100%"; }, 100);
      } else {
        // System Errors
        showError("SYSTEM FAILURE", error.message);
      }
    }
  }

  async function fetchGitHubData(owner, repo, number) {
    const prRes = await fetch(`https://api.github.com/repos/${owner}/${repo}/pulls/${number}`);

    if (prRes.status === 404) {
      throw new Error('REPO_IS_PRIVATE');
    }
    if (!prRes.ok) throw new Error('GITHUB_API_REFUSED');

    const prMeta = await prRes.json();
    const filesRes = await fetch(`https://api.github.com/repos/${owner}/${repo}/pulls/${number}/files?per_page=15`);
    const files = await filesRes.json();

    return { meta: prMeta, files: files };
  }

  function analyzeHeuristics(data) {
    const { meta, files } = data;
    let vibeScore = 50;
    let log = [];

    if (!meta.body || meta.body.length < 50) {
      vibeScore += 15;
      log.push("DESCRIPTION_MISSING (+15)");
    }

    files.forEach(f => {
      if (f.filename.includes('utils')) { vibeScore += 5; log.push("UTILS_DETECTED (+5)"); }
      if (f.filename.match(/fix|temp|hack|stuff/i)) { vibeScore += 10; log.push(`SUS_FILENAME [${f.filename}] (+10)`); }
      if (f.patch && f.patch.includes('console.log')) { vibeScore += 5; log.push("CONSOLE_LOG_LEFT_IN (+5)"); }
    });

    if (meta.additions > 500 && meta.deletions < 10) {
      vibeScore += 20;
      log.push("ONLY_ADD_NO_DELETE (+20)");
    }

    return { score: Math.min(100, Math.max(0, vibeScore)), log, fileCount: files.length };
  }

  async function callGemini(prData, heuristicData) {
    const fileSummaries = prData.files.map(f => `File: ${f.filename}\nDiff: ${f.patch ? f.patch.substring(0, 300) : 'Binary'}...`).join('\n---\n');

    const prompt = `
            Act as a cyberpunk hacker AI. Analyze this GitHub PR.
            PR Title: ${prData.meta.title}
            Desc: ${prData.meta.body || "None"}
            Heuristic Score: ${heuristicData.score}/100 (High = Vibe Coded).

            Code:
            ${fileSummaries}

            Is this "Vibe Coded" (reckless, cool, hacks) or "Not Vibe Coded" (boring, corporate, safe)?
            Return JSON:
            {
                "verdict": "VIBE CODED" | "NOT VIBE CODED" | "DANGEROUSLY VIBE CODED",
                "confidence_percent": number,
                "explanation": "Short, sarcastic, cyberpunk-style explanation."
            }
        `;

    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${GEMINI_API_KEY}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] })
    });

    const json = await response.json();
    const textRes = json.candidates[0].content.parts[0].text;
    const cleanJson = textRes.replace(/```json/g, '').replace(/```/g, '').trim();
    return JSON.parse(cleanJson);
  }

  function renderResults(heuristics, ai) {
    loadingSection.classList.add('hidden');
    resultsSection.classList.remove('hidden');

    // Set content
    document.getElementById('verdict-title').innerText = ai.verdict;
    document.getElementById('score-val').innerText = heuristics.score;
    document.getElementById('confidence-val').innerText = ai.confidence_percent + '%';
    document.getElementById('files-val').innerText = heuristics.fileCount;

    // Typewriter effect logic could go here, but simple text for now
    document.getElementById('ai-explanation').innerText = ai.explanation;

    document.getElementById('heuristics-list').innerHTML = heuristics.log.map(l => `<li>${l}</li>`).join('');

    // Apply visual theme
    const body = document.body;
    const fill = document.getElementById('vibe-meter-fill');

    // Reset animations
    fill.style.width = '0%';
    setTimeout(() => { fill.style.width = heuristics.score + '%'; }, 100);

    if (ai.verdict.includes('DANGEROUS')) {
      body.className = 'theme-danger';
    } else if (ai.verdict.includes('NOT')) {
      body.className = 'theme-safe';
    } else {
      body.className = 'theme-vibe';
    }
  }

  const delay = ms => new Promise(res => setTimeout(res, ms));
});
