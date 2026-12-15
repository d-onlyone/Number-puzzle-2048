const GRID_SIZE = 4;
const MAX_UNDO_HISTORY = 15;
const THEMES = [
    { id: "classic", icon: "☀️", label: "Klasik Hangat" },
    { id: "midnight", icon: "🌙", label: "Midnight Neon" },
    { id: "matcha", icon: "🍃", label: "Matcha Zen" }
];

const STORAGE_KEYS = {
    BEST_SCORE: "bestScore",
    GAME_STATE: "puzzle2048_state_v2",
    THEME: "puzzle2048_theme",
    SOUND: "puzzle2048_sound"
};

const DIRECTIONS = {
    left: { dr: 0, dc: -1 },
    right: { dr: 0, dc: 1 },
    up: { dr: -1, dc: 0 },
    down: { dr: 1, dc: 0 }
};

// State permainan
let grid = [];
let score = 0;
let bestScore = Number(localStorage.getItem(STORAGE_KEYS.BEST_SCORE)) || 0;
let moveCount = 0;
let hasWon = false;
let keepPlaying = false;
let gameOver = false;
let undoStack = [];
let nextTileId = 1;
let soundEnabled = localStorage.getItem(STORAGE_KEYS.SOUND) !== "false";
let currentThemeIndex = Math.max(
    0,
    THEMES.findIndex(t => t.id === localStorage.getItem(STORAGE_KEYS.THEME))
);
let audioCtx = null;
let celebrationFiredBest = false;

// Elemen DOM
const gameBoard = document.getElementById("game-board");
const boardFrame = document.querySelector(".board-frame");
const scoreDisplay = document.getElementById("score");
const bestScoreDisplay = document.getElementById("best-score");
const moveCountDisplay = document.getElementById("move-count");
const maxTileDisplay = document.getElementById("max-tile");
const scoreFloatContainer = document.getElementById("score-float-container");
const undoBtn = document.getElementById("undo-btn");
const restartBtn = document.getElementById("restart");
const playAgainBtn = document.getElementById("play-again");
const gameoverUndoBtn = document.getElementById("gameover-undo");
const keepPlayingBtn = document.getElementById("keep-playing");
const winRestartBtn = document.getElementById("win-restart");
const themeToggleBtn = document.getElementById("theme-toggle");
const themeIcon = document.getElementById("theme-icon");
const soundToggleBtn = document.getElementById("sound-toggle");
const soundIcon = document.getElementById("sound-icon");
const winOverlay = document.getElementById("win-overlay");
const gameOverOverlay = document.getElementById("game-over");
const finalScoreDisplay = document.getElementById("final-score");
const confettiCanvas = document.getElementById("confetti-canvas");

// --- Utilitas Audio (Web Audio API) ---
function getAudioContext() {
    if (!soundEnabled) return null;
    if (!audioCtx) {
        const AudioContextClass = window.AudioContext || window.webkitAudioContext;
        if (AudioContextClass) {
            audioCtx = new AudioContextClass();
        }
    }
    if (audioCtx && audioCtx.state === "suspended") {
        audioCtx.resume().catch(() => {});
    }
    return audioCtx;
}

function playTone(freq, duration, type = "sine", volume = 0.06, delay = 0) {
    const ctx = getAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + duration + 0.02);
}

function playMoveSound() {
    playTone(210, 0.065, "triangle", 0.035);
}

function playMergeSound(maxMergedValue) {
    const step = Math.min(11, Math.max(1, Math.log2(maxMergedValue)));
    const freq = 260 * Math.pow(1.075, step);
    playTone(freq, 0.13, "sine", 0.07);
    playTone(freq * 1.5, 0.11, "triangle", 0.03, 0.03);
}

function playWinSound() {
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
        playTone(freq, 0.28, "triangle", 0.075, i * 0.08);
    });
}

function playGameOverSound() {
    [330, 277.18, 220].forEach((freq, i) => {
        playTone(freq, 0.22, "sine", 0.055, i * 0.1);
    });
}

// --- Efek Confetti ---
let confettiParticles = [];
let confettiAnimId = null;

function launchConfetti(count = 70) {
    const ctx = confettiCanvas.getContext("2d");
    if (!ctx) return;

    const rect = boardFrame.getBoundingClientRect();
    confettiCanvas.width = rect.width;
    confettiCanvas.height = rect.height;

    const colors = ["#fbbf24", "#f97316", "#ec4899", "#38bdf8", "#4ade80", "#a855f7"];
    for (let i = 0; i < count; i++) {
        confettiParticles.push({
            x: rect.width * (0.2 + Math.random() * 0.6),
            y: rect.height * (0.25 + Math.random() * 0.3),
            vx: (Math.random() - 0.5) * 9,
            vy: -Math.random() * 7 - 2,
            size: Math.random() * 6 + 4,
            color: colors[Math.floor(Math.random() * colors.length)],
            rotation: Math.random() * Math.PI * 2,
            vRot: (Math.random() - 0.5) * 0.25,
            life: 1
        });
    }

    if (!confettiAnimId) {
        animateConfetti(ctx);
    }
}

function animateConfetti(ctx) {
    ctx.clearRect(0, 0, confettiCanvas.width, confettiCanvas.height);

    confettiParticles = confettiParticles.filter(p => p.life > 0.02);
    for (const p of confettiParticles) {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.24;
        p.vx *= 0.99;
        p.rotation += p.vRot;
        p.life -= 0.015;

        ctx.save();
        ctx.globalAlpha = Math.max(0, p.life);
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.6);
        ctx.restore();
    }

    if (confettiParticles.length > 0) {
        confettiAnimId = requestAnimationFrame(() => animateConfetti(ctx));
    } else {
        ctx.clearRect(0, 0, confettiCanvas.width, confettiCanvas.height);
        confettiAnimId = null;
    }
}

// --- Tema & Suara ---
function applyTheme(index) {
    currentThemeIndex = (index + THEMES.length) % THEMES.length;
    const theme = THEMES[currentThemeIndex];
    document.documentElement.setAttribute("data-theme", theme.id);
    themeIcon.textContent = theme.icon;
    themeToggleBtn.title = `Tema: ${theme.label} (klik untuk ganti)`;
    localStorage.setItem(STORAGE_KEYS.THEME, theme.id);
}

function updateSoundUI() {
    soundIcon.textContent = soundEnabled ? "🔊" : "🔇";
    soundToggleBtn.setAttribute("aria-pressed", String(soundEnabled));
    soundToggleBtn.title = soundEnabled ? "Suara aktif (klik untuk bisukan)" : "Suara bisu (klik untuk aktifkan)";
}

// --- Manajemen Grid & Ubin ---
function createEmptyGrid() {
    return Array.from({ length: GRID_SIZE }, () => Array(GRID_SIZE).fill(null));
}

function createTile(row, col, value, options = {}) {
    return {
        id: nextTileId++,
        row,
        col,
        prevRow: options.prevRow ?? row,
        prevCol: options.prevCol ?? col,
        value,
        isNew: Boolean(options.isNew),
        mergedFrom: options.mergedFrom || null
    };
}

function addRandomTile() {
    const emptyCells = [];
    for (let r = 0; r < GRID_SIZE; r++) {
        for (let c = 0; c < GRID_SIZE; c++) {
            if (!grid[r][c]) {
                emptyCells.push({ r, c });
            }
        }
    }

    if (emptyCells.length === 0) return null;

    const { r, c } = emptyCells[Math.floor(Math.random() * emptyCells.length)];
    const value = Math.random() < 0.9 ? 2 : 4;
    const tile = createTile(r, c, value, { isNew: true });
    grid[r][c] = tile;
    return tile;
}

function serializeGridValues() {
    return grid.map(row => row.map(tile => (tile ? tile.value : 0)));
}

function restoreGridFromValues(values) {
    const newGrid = createEmptyGrid();
    for (let r = 0; r < GRID_SIZE; r++) {
        for (let c = 0; c < GRID_SIZE; c++) {
            const val = values[r]?.[c] || 0;
            if (val > 0) {
                newGrid[r][c] = createTile(r, c, val);
            }
        }
    }
    grid = newGrid;
}

function saveSnapshot() {
    undoStack.push({
        values: serializeGridValues(),
        score,
        moveCount,
        hasWon,
        keepPlaying
    });
    if (undoStack.length > MAX_UNDO_HISTORY) {
        undoStack.shift();
    }
}

function persistState() {
    const payload = {
        values: serializeGridValues(),
        score,
        moveCount,
        hasWon,
        keepPlaying,
        gameOver
    };
    localStorage.setItem(STORAGE_KEYS.GAME_STATE, JSON.stringify(payload));
}

function loadPersistedState() {
    try {
        const raw = localStorage.getItem(STORAGE_KEYS.GAME_STATE);
        if (!raw) return false;
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed.values) || parsed.values.length !== GRID_SIZE) {
            return false;
        }
        const hasAnyTile = parsed.values.some(row => row.some(v => v > 0));
        if (!hasAnyTile) return false;

        restoreGridFromValues(parsed.values);
        score = Number(parsed.score) || 0;
        moveCount = Number(parsed.moveCount) || 0;
        hasWon = Boolean(parsed.hasWon);
        keepPlaying = Boolean(parsed.keepPlaying);
        gameOver = Boolean(parsed.gameOver);
        return true;
    } catch {
        return false;
    }
}

// --- Rendering ---
function buildTileElement(tile, options = {}) {
    const el = document.createElement("div");
    el.classList.add("tile");

    if (tile.value > 2048) {
        el.classList.add("tile-super");
    } else {
        el.classList.add(`tile-${tile.value}`);
    }

    if (tile.isNew) el.classList.add("tile-new");
    if (tile.mergedFrom) el.classList.add("tile-merged");
    if (options.mergingUnder) el.classList.add("tile-merging-under");

    const startRow = options.usePrev ? tile.prevRow : tile.row;
    const startCol = options.usePrev ? tile.prevCol : tile.col;
    el.style.setProperty("--row", startRow);
    el.style.setProperty("--col", startCol);

    const inner = document.createElement("div");
    inner.classList.add("tile-inner");
    inner.textContent = tile.value;
    el.appendChild(inner);

    return el;
}

function renderBoard(animateSlide = false) {
    gameBoard.innerHTML = "";
    const animatedNodes = [];

    for (let r = 0; r < GRID_SIZE; r++) {
        for (let c = 0; c < GRID_SIZE; c++) {
            const tile = grid[r][c];
            if (!tile) continue;

            if (tile.mergedFrom) {
                for (const sourceTile of tile.mergedFrom) {
                    const sourceEl = buildTileElement(sourceTile, {
                        usePrev: animateSlide,
                        mergingUnder: true
                    });
                    gameBoard.appendChild(sourceEl);
                    if (animateSlide) {
                        animatedNodes.push({
                            el: sourceEl,
                            row: tile.row,
                            col: tile.col,
                            removeAfter: true
                        });
                    }
                }
            }

            const tileEl = buildTileElement(tile, {
                usePrev: animateSlide && !tile.mergedFrom && !tile.isNew
            });
            gameBoard.appendChild(tileEl);

            if (animateSlide && !tile.mergedFrom && !tile.isNew &&
                (tile.prevRow !== tile.row || tile.prevCol !== tile.col)) {
                animatedNodes.push({
                    el: tileEl,
                    row: tile.row,
                    col: tile.col,
                    removeAfter: false
                });
            }
        }
    }

    if (animateSlide && animatedNodes.length > 0) {
        // Memaksa reflow agar browser mencatat posisi awal sebelum transisi CSS
        void gameBoard.offsetWidth;
        for (const item of animatedNodes) {
            item.el.style.setProperty("--row", item.row);
            item.el.style.setProperty("--col", item.col);
            if (item.removeAfter) {
                setTimeout(() => item.el.remove(), 145);
            }
        }
    }

    updateStatsUI();
}

function showScorePopup(points) {
    if (points <= 0) return;
    const popup = document.createElement("span");
    popup.className = "score-float";
    popup.textContent = `+${points}`;
    scoreFloatContainer.appendChild(popup);
    setTimeout(() => popup.remove(), 760);
}

function updateStatsUI() {
    scoreDisplay.textContent = score;
    bestScoreDisplay.textContent = bestScore;
    moveCountDisplay.textContent = moveCount;

    let maxVal = 0;
    for (let r = 0; r < GRID_SIZE; r++) {
        for (let c = 0; c < GRID_SIZE; c++) {
            if (grid[r][c] && grid[r][c].value > maxVal) {
                maxVal = grid[r][c].value;
            }
        }
    }
    maxTileDisplay.textContent = maxVal || 2;

    undoBtn.disabled = undoStack.length === 0;
    if (gameoverUndoBtn) {
        gameoverUndoBtn.disabled = undoStack.length === 0;
    }

    if (hasWon && !keepPlaying) {
        winOverlay.classList.remove("hidden");
    } else {
        winOverlay.classList.add("hidden");
    }

    if (gameOver) {
        finalScoreDisplay.textContent = score;
        gameOverOverlay.classList.remove("hidden");
    } else {
        gameOverOverlay.classList.add("hidden");
    }
}

// --- Logika Pergerakan ---
function isWithinBounds(r, c) {
    return r >= 0 && r < GRID_SIZE && c >= 0 && c < GRID_SIZE;
}

function findFarthestPosition(startR, startC, vector) {
    let prevR = startR;
    let prevC = startC;
    let nextR = startR + vector.dr;
    let nextC = startC + vector.dc;

    while (isWithinBounds(nextR, nextC) && !grid[nextR][nextC]) {
        prevR = nextR;
        prevC = nextC;
        nextR += vector.dr;
        nextC += vector.dc;
    }

    return {
        farthest: { r: prevR, c: prevC },
        next: { r: nextR, c: nextC }
    };
}

function hasAvailableMoves() {
    for (let r = 0; r < GRID_SIZE; r++) {
        for (let c = 0; c < GRID_SIZE; c++) {
            const tile = grid[r][c];
            if (!tile) return true;

            if (r + 1 < GRID_SIZE && grid[r + 1][c] && grid[r + 1][c].value === tile.value) {
                return true;
            }
            if (c + 1 < GRID_SIZE && grid[r][c + 1] && grid[r][c + 1].value === tile.value) {
                return true;
            }
        }
    }
    return false;
}

function move(directionKey) {
    if (gameOver || (hasWon && !keepPlaying)) return;

    const vector = DIRECTIONS[directionKey];
    if (!vector) return;

    const rows = [0, 1, 2, 3];
    const cols = [0, 1, 2, 3];
    if (vector.dr === 1) rows.reverse();
    if (vector.dc === 1) cols.reverse();

    // Siapkan status sebelum geser
    saveSnapshot();
    const mergedFlags = Array.from({ length: GRID_SIZE }, () => Array(GRID_SIZE).fill(false));

    for (let r = 0; r < GRID_SIZE; r++) {
        for (let c = 0; c < GRID_SIZE; c++) {
            const t = grid[r][c];
            if (t) {
                t.prevRow = t.row;
                t.prevCol = t.col;
                t.isNew = false;
                t.mergedFrom = null;
            }
        }
    }

    let moved = false;
    let gainedScore = 0;
    let maxMerged = 0;
    let justWon = false;

    for (const r of rows) {
        for (const c of cols) {
            const tile = grid[r][c];
            if (!tile) continue;

            const { farthest, next } = findFarthestPosition(r, c, vector);
            const targetTile = isWithinBounds(next.r, next.c) ? grid[next.r][next.c] : null;

            if (targetTile && targetTile.value === tile.value && !mergedFlags[next.r][next.c]) {
                const newValue = tile.value * 2;
                const mergedTile = createTile(next.r, next.c, newValue, {
                    mergedFrom: [targetTile, tile]
                });

                tile.row = next.r;
                tile.col = next.c;

                grid[r][c] = null;
                grid[next.r][next.c] = mergedTile;
                mergedFlags[next.r][next.c] = true;

                gainedScore += newValue;
                maxMerged = Math.max(maxMerged, newValue);
                moved = true;

                if (newValue === 2048 && !hasWon) {
                    hasWon = true;
                    justWon = true;
                }
            } else {
                if (farthest.r !== r || farthest.c !== c) {
                    grid[r][c] = null;
                    grid[farthest.r][farthest.c] = tile;
                    tile.row = farthest.r;
                    tile.col = farthest.c;
                    moved = true;
                }
            }
        }
    }

    if (!moved) {
        undoStack.pop();
        return;
    }

    moveCount += 1;
    score += gainedScore;

    if (score > bestScore) {
        const beatMeaningfulRecord = bestScore >= 200 && !celebrationFiredBest;
        bestScore = score;
        localStorage.setItem(STORAGE_KEYS.BEST_SCORE, String(bestScore));
        if (beatMeaningfulRecord) {
            celebrationFiredBest = true;
            launchConfetti(40);
        }
    }

    addRandomTile();

    if (!hasAvailableMoves()) {
        gameOver = true;
    }

    renderBoard(true);
    showScorePopup(gainedScore);
    persistState();

    if (justWon) {
        playWinSound();
        launchConfetti(95);
    } else if (gameOver) {
        playGameOverSound();
        boardFrame.classList.remove("shake");
        void boardFrame.offsetWidth;
        boardFrame.classList.add("shake");
    } else if (maxMerged > 0) {
        playMergeSound(maxMerged);
    } else {
        playMoveSound();
    }
}

// --- Kontrol Permainan ---
function startNewGame() {
    grid = createEmptyGrid();
    score = 0;
    moveCount = 0;
    hasWon = false;
    keepPlaying = false;
    gameOver = false;
    undoStack = [];
    celebrationFiredBest = false;

    addRandomTile();
    addRandomTile();
    renderBoard(false);
    persistState();
}

function undoMove() {
    if (undoStack.length === 0) return;

    const previous = undoStack.pop();
    restoreGridFromValues(previous.values);
    score = previous.score;
    moveCount = previous.moveCount;
    hasWon = previous.hasWon;
    keepPlaying = previous.keepPlaying;
    gameOver = false;

    renderBoard(false);
    persistState();
    playTone(300, 0.08, "sine", 0.04);
}

function continuePast2048() {
    keepPlaying = true;
    updateStatsUI();
    persistState();
}

// --- Event Listeners ---
document.addEventListener("keydown", event => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;

    const key = event.key;
    switch (key) {
        case "ArrowLeft":
        case "a":
        case "A":
            event.preventDefault();
            move("left");
            break;
        case "ArrowRight":
        case "d":
        case "D":
            event.preventDefault();
            move("right");
            break;
        case "ArrowUp":
        case "w":
        case "W":
            event.preventDefault();
            move("up");
            break;
        case "ArrowDown":
        case "s":
        case "S":
            event.preventDefault();
            move("down");
            break;
        case "z":
        case "Z":
        case "Backspace":
            event.preventDefault();
            undoMove();
            break;
        case "r":
        case "R":
            event.preventDefault();
            startNewGame();
            break;
    }
});

// Dukungan Swipe (Sentuhan & Pointer Mouse)
let pointerStartX = null;
let pointerStartY = null;

boardFrame.addEventListener("pointerdown", event => {
    if (event.target.closest("button")) return;
    pointerStartX = event.clientX;
    pointerStartY = event.clientY;
});

boardFrame.addEventListener("pointerup", event => {
    if (pointerStartX === null || pointerStartY === null) return;

    const dx = event.clientX - pointerStartX;
    const dy = event.clientY - pointerStartY;
    pointerStartX = null;
    pointerStartY = null;

    const minSwipeDistance = 24;
    if (Math.abs(dx) < minSwipeDistance && Math.abs(dy) < minSwipeDistance) {
        return;
    }

    if (Math.abs(dx) > Math.abs(dy)) {
        move(dx > 0 ? "right" : "left");
    } else {
        move(dy > 0 ? "down" : "up");
    }
});

boardFrame.addEventListener("pointercancel", () => {
    pointerStartX = null;
    pointerStartY = null;
});

// Tombol UI
restartBtn.addEventListener("click", startNewGame);
playAgainBtn.addEventListener("click", startNewGame);
winRestartBtn.addEventListener("click", startNewGame);
undoBtn.addEventListener("click", undoMove);
gameoverUndoBtn.addEventListener("click", undoMove);
keepPlayingBtn.addEventListener("click", continuePast2048);

themeToggleBtn.addEventListener("click", () => {
    applyTheme(currentThemeIndex + 1);
    playTone(440, 0.06, "sine", 0.03);
});

soundToggleBtn.addEventListener("click", () => {
    soundEnabled = !soundEnabled;
    localStorage.setItem(STORAGE_KEYS.SOUND, String(soundEnabled));
    updateSoundUI();
    if (soundEnabled) {
        playTone(520, 0.08, "triangle", 0.05);
    }
});

// Inisialisasi aplikasi
applyTheme(currentThemeIndex);
updateSoundUI();

if (!loadPersistedState()) {
    startNewGame();
} else {
    renderBoard(false);
}
