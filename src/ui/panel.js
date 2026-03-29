(function () {
  // Wait for webviewApi to be available
  function init() {
    if (typeof webviewApi === 'undefined') {
      console.log('[RAG Panel] webviewApi not ready, retrying...');
      setTimeout(init, 100);
      return;
    }

    console.log('[RAG Panel] webviewApi ready, initializing...');

    const buildIndexBtn = document.getElementById('buildIndexBtn');
    const questionInput = document.getElementById('questionInput');
    const askBtn = document.getElementById('askBtn');
    const answerDiv = document.getElementById('answer');
    const sourcesDiv = document.getElementById('sources');

    if (!buildIndexBtn || !questionInput || !askBtn || !answerDiv || !sourcesDiv) {
      console.error('[RAG Panel] DOM elements not found');
      return;
    }

    function setStatus(msg) {
      answerDiv.textContent = msg;
      answerDiv.className = 'status';
    }

    function clearStatus() {
      answerDiv.className = '';
    }

    // Verify two-way messaging on load
    webviewApi.postMessage({ type: 'ping' }).then(function (response) {
      console.log('[RAG Panel] ping response:', response);
    }).catch(function (err) {
      console.error('[RAG Panel] ping failed:', err);
    });

    buildIndexBtn.addEventListener('click', function () {
      console.log('[RAG Panel] Build Index clicked');
      buildIndexBtn.disabled = true;
      setStatus('Building index… (downloading model on first run, may take a few minutes)');

      webviewApi.postMessage({ type: 'buildIndex' }).then(function () {
        // Poll getStatus until done
        var pollInterval = setInterval(function () {
          webviewApi.postMessage({ type: 'getStatus' }).then(function (r) {
            var msg = r.payload || '';
            setStatus(msg);
            if (msg.startsWith('Done:') || msg.startsWith('Error:')) {
              clearInterval(pollInterval);
              buildIndexBtn.disabled = false;
            }
          });
        }, 1500);
      }).catch(function (err) {
        console.error('[RAG Panel] buildIndex error:', err);
        answerDiv.textContent = 'Error: ' + (err && err.message ? err.message : String(err));
        buildIndexBtn.disabled = false;
      });
    });

    askBtn.addEventListener('click', function () {
      const question = questionInput.value.trim();
      if (!question) return;

      askBtn.disabled = true;
      setStatus('Thinking…');
      sourcesDiv.innerHTML = '';

      webviewApi.postMessage({ type: 'askQuestion', payload: question }).then(function (response) {
        clearStatus();
        const { answer, sources } = response.payload;
        answerDiv.textContent = answer;

        if (sources && sources.length > 0) {
          sourcesDiv.innerHTML = 'Sources: ' + sources.map(function (s) {
            return '<span>' + s + '</span>';
          }).join('');
        }

        askBtn.disabled = false;
      });
    });

    // Allow asking with Enter key
    questionInput.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') askBtn.click();
    });
  }

  // Start initialization
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
