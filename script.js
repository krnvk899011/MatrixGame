
// ==========================================
// 1. ГЛОБАЛЬНЫЕ ПЕРЕМЕННЫЕ
// ==========================================

const EPS = 1e-8;

const colors = [
    "#60a5fa",
    "#fb923c",
    "#c084fc",
    "#f472b6",
    "#22d3ee",
    "#eab308",
    "#a3e635",
    "#f87171"
];

const stepNames = [
    "Границы",
    "Стратегии",
    "Прямые",
    "Граница",
    "Оптимум",
    "Вероятности",
    "Проверка"
];

let game = null;
let steps = [];
let currentStep = 0;
let probability = 0.5;
let visibleLines = [];
let animationTimer = null;
let animationFrame = null;
let fullMode = false;
let graphCoordinates = null;

const canvas = document.getElementById("graph");
const ctx = canvas.getContext("2d");

function element(id) {
    return document.getElementById(id);
}

function color(name) {
    return getComputedStyle(document.body)
        .getPropertyValue(name).trim();
}


// ==========================================
// 2. ВСПОМОГАТЕЛЬНЫЕ ФУНКЦИИ
// ==========================================

// Преобразование числа в обыкновенную дробь

function fraction(value) {
    if (Math.abs(value) < EPS) {
        return "0";
    }

    for (let d = 1; d <= 1000; d++) {
        const n = Math.round(value * d);

        if (Math.abs(value - n / d) < EPS) {
            return d === 1 ? String(n) : `${n}/${d}`;
        }
    }

    return Number(value.toFixed(6)).toString();
}

function vector(values) {
    return "(" + values.map(fraction).join("; ") + ")";
}

function formula(text) {
    return `<div class="formula">${text}</div>`;
}

function toggleTheme() {
    document.body.classList.toggle("light");
    drawGraph();
}


// ==========================================
// 3. РАБОТА С МАТРИЦЕЙ
// ==========================================

function createMatrix(values = null) {
    const m = Number(element("rows").value);
    const n = Number(element("cols").value);

    if (!Number.isInteger(m) ||
        !Number.isInteger(n) ||
        m < 2 || n < 2 ||
        m > 20 || n > 20 ||
        (m !== 2 && n !== 2)) {

        element("error").textContent =
            "Допустимы матрицы 2×n или m×2, до 20 элементов в строке или столбце.";

        return;
    }

    resetResult();

    const matrix = element("matrix");
    matrix.innerHTML = "";

    for (let i = 0; i < m; i++) {
        const row = document.createElement("div");
        row.className = "matrix-row";

        for (let j = 0; j < n; j++) {
            const input = document.createElement("input");

            input.type = "number";
            input.step = "any";
            input.value = values ? values[i][j] : 0;

            input.addEventListener("input", resetResult);

            row.appendChild(input);
        }

        matrix.appendChild(row);
    }
}

function readMatrix() {
    const rows = document.querySelectorAll(".matrix-row");
    const A = [];

    for (const row of rows) {
        const values = [];

        for (const input of row.querySelectorAll("input")) {
            const value = Number(input.value);

            if (input.value.trim() === "" ||
                !Number.isFinite(value)) {

                throw new Error("Заполните все элементы матрицы.");
            }

            values.push(value);
        }

        A.push(values);
    }

    if (A.length === 0) {
        throw new Error("Сначала создайте матрицу.");
    }

    return A;
}

function transpose() {
    try {
        const A = readMatrix();

        const T = A[0].map((_, j) =>
            A.map(row => row[j])
        );

        element("rows").value = T.length;
        element("cols").value = T[0].length;

        createMatrix(T);

    } catch (error) {
        element("error").textContent = error.message;
    }
}

function loadExample(number) {
    const A = number === 32
        ? [[3, 9, 5], [8, 3, 4]]
        : [[5, 2, 1], [4, 6, 8]];

    element("rows").value = 2;
    element("cols").value = 3;

    createMatrix(A);
}

function randomMatrix() {
    const m = Number(element("rows").value);
    const n = Number(element("cols").value);

    if (!Number.isInteger(m) ||
        !Number.isInteger(n) ||
        m < 2 || n < 2 ||
        m > 20 || n > 20 ||
        (m !== 2 && n !== 2)) {

        element("error").textContent =
            "Некорректная размерность матрицы.";

        return;
    }

    const A = Array.from({length: m}, () =>
        Array.from({length: n}, () =>
            Math.floor(Math.random() * 21) - 5
        )
    );

    createMatrix(A);
}

function resetResult() {
    stopAnimation();
    cancelAnimationFrame(animationFrame);

    game = null;
    steps = [];
    currentStep = 0;
    fullMode = false;
    graphCoordinates = null;

    element("alpha").textContent = "—";
    element("beta").textContent = "—";
    element("error").textContent = "";
    element("saddleStatus").textContent = "Ожидание решения";
    element("graphType").textContent = "Ожидание";
    element("answer").textContent = "Решение пока не получено.";
    element("solution").textContent = "Запустите решение.";
    element("stepNavigation").innerHTML = "";
    element("legend").innerHTML = "";
    element("liveValues").innerHTML = "";
    element("progress").style.width = "0%";
    element("stepCounter").textContent = "Этап 0 из 7";
    element("tooltip").style.display = "none";

    probability = 0.5;
    element("probability").value = 0.5;
    element("probabilityValue").textContent = "0.500";
    element("probabilityFirst").style.width = "50%";
    element("probabilitySecond").style.width = "50%";
    element("firstLabel").textContent = "x₁ = 50%";
    element("secondLabel").textContent = "x₂ = 50%";

    drawGraph();
}


// ==========================================
// 4. МАТЕМАТИЧЕСКИЙ АЛГОРИТМ
// ==========================================

// Значение линейной функции

function lineValue(line, t) {
    return line.b + line.k * t;
}

// Нижняя или верхняя граница

function boundary(lines, t, isLower) {
    const values = lines.map(line => lineValue(line, t));

    return isLower
        ? Math.min(...values)
        : Math.max(...values);
}

// Нахождение пересечений прямых

function findIntersections(lines) {
    const points = [0, 1];

    for (let i = 0; i < lines.length; i++) {
        for (let j = i + 1; j < lines.length; j++) {

            const denominator = lines[i].k - lines[j].k;

            if (Math.abs(denominator) < EPS) {
                continue;
            }

            const t =
                (lines[j].b - lines[i].b) / denominator;

            if (t >= 0 && t <= 1) {
                points.push(t);
            }
        }
    }

    points.sort((a, b) => a - b);

    return points.filter((t, i) =>
        i === 0 || Math.abs(t - points[i - 1]) > EPS
    );
}

// Поиск оптимальной точки

function findOptimum(lines, points, isLower) {
    let bestT = points[0];
    let bestV = boundary(lines, bestT, isLower);

    for (const t of points) {
        const v = boundary(lines, t, isLower);

        if ((isLower && v > bestV + EPS) ||
            (!isLower && v < bestV - EPS)) {

            bestT = t;
            bestV = v;
        }
    }

    return {t: bestT, v: bestV};
}

// Определение стратегии другого игрока

function findOtherStrategy(lines, active, v) {
    const result = new Array(lines.length).fill(0);

    // Случай горизонтальной активной прямой

    for (const i of active) {
        if (Math.abs(lines[i].k) < EPS) {
            result[i] = 1;
            return result;
        }
    }

    // Случай двух активных прямых

    for (let a = 0; a < active.length; a++) {
        for (let b = a + 1; b < active.length; b++) {

            const i = active[a];
            const j = active[b];

            const denominator = lines[i].k - lines[j].k;

            if (Math.abs(denominator) < EPS) {
                continue;
            }

            const p = -lines[j].k / denominator;
            const q = 1 - p;

            const expected =
                p * lines[i].b + q * lines[j].b;

            if (p >= -EPS && q >= -EPS &&
                Math.abs(expected - v) < EPS) {

                result[i] = Math.max(0, p);
                result[j] = Math.max(0, q);

                return result;
            }
        }
    }

    throw new Error(
        "Не удалось определить стратегию с заданной точностью."
    );
}

// Основной математический расчет

function calculate(A) {
    const m = A.length;
    const n = A[0].length;

    if (m !== 2 && n !== 2) {
        throw new Error("Некорректная размерность матрицы.");
    }

    const rowMin = A.map(row => Math.min(...row));

    const colMax = A[0].map((_, j) =>
        Math.max(...A.map(row => row[j]))
    );

    const alpha = Math.max(...rowMin);
    const beta = Math.min(...colMax);

    const isLower = m === 2;
    const name = isLower ? "V" : "U";
    const variable = isLower ? "x₁" : "y₁";
    const second = isLower ? "x₂" : "y₂";

    const pairs = isLower
        ? A[0].map((a, j) => [a, A[1][j]])
        : A.map(row => [row[0], row[1]]);

    const lines = pairs.map(([a, b], i) => ({
        a: a,
        b: b,
        k: a - b,
        name: name + (i + 1),
        color: colors[i % colors.length]
    }));

    const points = findIntersections(lines);
    const saddle = alpha === beta;

    let x;
    let y;
    let t;
    let v;

    if (saddle) {
        x = new Array(m).fill(0);
        y = new Array(n).fill(0);

        x[rowMin.indexOf(alpha)] = 1;
        y[colMax.indexOf(beta)] = 1;

        v = alpha;
        t = isLower ? x[0] : y[0];

    } else {
        const optimal = findOptimum(
            lines, points, isLower
        );

        t = optimal.t;
        v = optimal.v;

        const active = lines
            .map((line, i) =>
                Math.abs(lineValue(line, t) - v) < EPS
                    ? i : -1
            )
            .filter(i => i !== -1);

        const other = findOtherStrategy(lines, active, v);

        if (isLower) {
            x = [t, 1 - t];
            y = other;
        } else {
            x = other;
            y = [t, 1 - t];
        }
    }

    const active = lines
        .map((line, i) =>
            Math.abs(lineValue(line, t) - v) < EPS
                ? i : -1
        )
        .filter(i => i !== -1);

    // Проверка оптимальности стратегий

    const guaranteed = Math.min(
        ...A[0].map((_, j) =>
            A.reduce((sum, row, i) =>
                sum + row[j] * x[i], 0)
        )
    );

    const maximumLoss = Math.max(
        ...A.map(row =>
            row.reduce((sum, a, j) =>
                sum + a * y[j], 0)
        )
    );

    const correct =
        Math.abs(guaranteed - v) < EPS &&
        Math.abs(maximumLoss - v) < EPS &&
        alpha <= v + EPS &&
        v <= beta + EPS &&
        Math.abs(x.reduce((s, p) => s + p, 0) - 1) < EPS &&
        Math.abs(y.reduce((s, p) => s + p, 0) - 1) < EPS &&
        x.every(p => p >= -EPS) &&
        y.every(p => p >= -EPS);

    return {
        A, m, n,
        alpha, beta,
        rowMin, colMax,
        isLower, saddle,
        name, variable, second,
        lines, points, active,
        t, v, x, y,
        guaranteed, maximumLoss,
        correct
    };
}


// ==========================================
// 5. ФОРМИРОВАНИЕ ПОШАГОВОГО РЕШЕНИЯ
// ==========================================

function buildSteps(g) {
    const result = [];

    // Этап 1

    let html = "<h3>1. Проверка наличия седловой точки</h3>";

    g.rowMin.forEach((value, i) => {
        html += formula(
            `α${i + 1} = min(${g.A[i].join("; ")})
             = ${fraction(value)}`
        );
    });

    html += formula(
        `α = max(${g.rowMin.map(fraction).join("; ")})
         = ${fraction(g.alpha)}`
    );

    g.colMax.forEach((value, j) => {
        html += formula(
            `β${j + 1} = max(${g.A.map(r => r[j]).join("; ")})
             = ${fraction(value)}`
        );
    });

    html += formula(
        `β = min(${g.colMax.map(fraction).join("; ")})
         = ${fraction(g.beta)}`
    );

    html += g.saddle
        ? "<p class='success'>α = β. Седловая точка существует.</p>"
        : "<p>α ≠ β. Седловой точки нет. Переходим к смешанным стратегиям.</p>";

    result.push(html);

    // Для игры с седловой точкой

    if (g.saddle) {
        result.push(
            "<h3>2. Решение в чистых стратегиях</h3>" +
            formula("x* = " + vector(g.x)) +
            formula("y* = " + vector(g.y)) +
            formula("v = " + fraction(g.v)) +
            "<p>Графический метод для поиска решения не требуется.</p>"
        );

        return result;
    }

    // Этап 2

    html = "<h3>2. Смешанные стратегии игроков</h3>";

    html += formula(
        "x = (" + Array.from(
            {length: g.m}, (_, i) => "x" + (i + 1)
        ).join("; ") + ")"
    );

    html += formula(
        "y = (" + Array.from(
            {length: g.n}, (_, i) => "y" + (i + 1)
        ).join("; ") + ")"
    );

    html += formula(
        Array.from(
            {length: g.m}, (_, i) => "x" + (i + 1)
        ).join(" + ") + " = 1"
    );

    html += formula(
        Array.from(
            {length: g.n}, (_, i) => "y" + (i + 1)
        ).join(" + ") + " = 1"
    );

    html += "<p>Все вероятности неотрицательны.</p>";

    html += formula(
        `${g.second} = 1 − ${g.variable}`
    );

    result.push(html);

    // Этап 3

    html = "<h3>3. Построение прямых</h3>";

    g.lines.forEach(line => {
        const sign = line.k >= 0 ? "+" : "−";

        html += formula(
            `<span style="color:${line.color}">
                ${line.name}
             </span>
             = (${fraction(line.a)})${g.variable}
             + (${fraction(line.b)})${g.second}
             = ${fraction(line.b)}
             ${sign} ${fraction(Math.abs(line.k))}${g.variable}`
        );
    });

    html += `<table>
        <tr>
            <th>Прямая</th>
            <th>${g.variable} = 0</th>
            <th>${g.variable} = 1</th>
        </tr>`;

    g.lines.forEach(line => {
        html += `<tr>
            <td style="color:${line.color}">${line.name}</td>
            <td>${fraction(line.b)}</td>
            <td>${fraction(line.a)}</td>
        </tr>`;
    });

    html += "</table>";

    result.push(html);

    // Этап 4

    html = "<h3>4. Выделение границы</h3>";

    if (g.isLower) {
        html += "<p>Для каждого значения вероятности выбираем наименьший ожидаемый выигрыш.</p>";
        html += formula("L(x₁, x₂) = min Vⱼ");
        html += formula("v = max L(x₁, x₂)");
    } else {
        html += "<p>Для каждого значения вероятности выбираем наибольший ожидаемый проигрыш второго игрока.</p>";
        html += formula("H(y₁, y₂) = max Uᵢ");
        html += formula("v = min H(y₁, y₂)");
    }

    html += "<p>Зеленая ломаная на графике показывает соответствующую границу.</p>";

    result.push(html);

    // Этап 5

    html = "<h3>5. Нахождение оптимальной точки</h3>";

    html += `<table>
        <tr>
            <th>${g.variable}</th>
            <th>Значение границы</th>
        </tr>`;

    g.points.forEach(t => {
        const value = boundary(g.lines, t, g.isLower);

        html += `<tr class="${Math.abs(t - g.t) < EPS
            ? "optimal-row" : ""}">
            <td>${fraction(t)}</td>
            <td>${fraction(value)}</td>
        </tr>`;
    });

    html += "</table>";

    html += "<p>Активные прямые: " +
        g.active.map(i => g.lines[i].name).join(", ") +
        ".</p>";

    const other = g.isLower ? g.y : g.x;

    const support = other
        .map((p, i) => p > EPS ? i : -1)
        .filter(i => i !== -1);

    if (support.length === 2) {
        const a = g.lines[support[0]];
        const b = g.lines[support[1]];

        html += formula(`${a.name} = ${b.name}`);

        html += formula(
            `(${fraction(a.a)})${g.variable}
             + (${fraction(a.b)})${g.second}
             =
             (${fraction(b.a)})${g.variable}
             + (${fraction(b.b)})${g.second}`
        );

        html += formula(
            `${g.variable} + ${g.second} = 1`
        );

        html += formula(
            `(${fraction(a.k - b.k)})${g.variable}
             = ${fraction(b.b - a.b)}`
        );
    }

    html += formula(
        `${g.variable}* = ${fraction(g.t)};
         ${g.second}* = ${fraction(1 - g.t)}`
    );

    const activeLine = g.lines[g.active[0]];

    html += formula(
        `v = (${fraction(activeLine.a)}) · ${fraction(g.t)}
         + (${fraction(activeLine.b)}) · ${fraction(1 - g.t)}
         = ${fraction(g.v)}`
    );

    result.push(html);

    // Этап 6

    html = "<h3>6. Оптимальные стратегии игроков</h3>";

    const otherName = g.isLower ? "y" : "x";

    other.forEach((p, i) => {
        if (p < EPS) {
            html += formula(`${otherName}${i + 1} = 0`);
        }
    });

    if (support.length === 2) {
        const i = support[0];
        const j = support[1];

        html += "<p>Составляем систему уравнений:</p>";

        html += formula(
            `(${fraction(g.lines[i].a)})${otherName}${i + 1}
             + (${fraction(g.lines[j].a)})${otherName}${j + 1}
             = ${fraction(g.v)}`
        );

        html += formula(
            `${otherName}${i + 1} + ${otherName}${j + 1} = 1`
        );

        // Равенство выигрышей по двум стратегиям

        html += formula(
            `(${fraction(g.lines[i].k)})${otherName}${i + 1}
             + (${fraction(g.lines[j].k)})${otherName}${j + 1}
             = 0`
        );

        html += formula(
            `${otherName}${i + 1} = ${fraction(other[i])};
             ${otherName}${j + 1} = ${fraction(other[j])}`
        );
    } else {
        html += "<p>Оптимальная стратегия другого игрока является чистой.</p>";
    }

    html += formula("x* = " + vector(g.x));
    html += formula("y* = " + vector(g.y));

    result.push(html);

    // Этап 7

    html = "<h3>7. Проверка решения</h3>";

    html += formula(
        `${fraction(g.alpha)} ≤ ${fraction(g.v)}
         ≤ ${fraction(g.beta)}`
    );

    html += formula(
        `Гарантированный выигрыш = ${fraction(g.guaranteed)}`
    );

    html += formula(
        `Максимальный проигрыш = ${fraction(g.maximumLoss)}`
    );

    html += formula("Σxᵢ = 1; Σyⱼ = 1");

    html += g.correct
        ? "<p class='success'>✓ Все условия оптимальности выполнены.</p>"
        : "<p class='error'>Обнаружена вычислительная погрешность.</p>";

    result.push(html);

    return result;
}


// ==========================================
// 6. ЗАПУСК РЕШЕНИЯ
// ==========================================

function solve(automatic = false) {
    try {
        stopAnimation();
        cancelAnimationFrame(animationFrame);

        const A = readMatrix();

        game = calculate(A);
        steps = buildSteps(game);

        visibleLines = game.lines.map(() => true);

        probability = 0.5;
        currentStep = automatic ? 0 : steps.length - 1;
        fullMode = !automatic;

        element("error").textContent = "";

        element("alpha").textContent = fraction(game.alpha);
        element("beta").textContent = fraction(game.beta);

        element("saddleStatus").textContent = game.saddle
            ? "Седловая точка существует"
            : "Седловая точка отсутствует";

        element("graphType").textContent = game.isLower
            ? "Нижняя граница · max"
            : "Верхняя граница · min";

        element("probability").value = probability;

        createLegend();
        updateProbability();
        renderStep();

        if (automatic) {
            startAnimation();
        } else {
            animateGraph();
        }

    } catch (error) {
        resetResult();
        element("error").textContent = error.message;
    }
}


// ==========================================
// 7. ПОШАГОВАЯ НАВИГАЦИЯ
// ==========================================

function renderStep() {
    if (!game) return;

    const nav = element("stepNavigation");
    nav.innerHTML = "";

    steps.forEach((_, i) => {
        const button = document.createElement("button");

        button.className = "step-button";

        if (i === currentStep) {
            button.classList.add("current");
        } else if (i < currentStep) {
            button.classList.add("completed");
        }

        button.textContent = game.saddle
            ? `Этап ${i + 1}`
            : `${i + 1}. ${stepNames[i]}`;

        button.onclick = () => {
            stopAnimation();
            fullMode = false;
            currentStep = i;
            renderStep();
        };

        nav.appendChild(button);
    });

    element("progress").style.width =
        ((currentStep + 1) / steps.length * 100) + "%";

    element("stepCounter").textContent =
        `Этап ${currentStep + 1} из ${steps.length}`;

    element("solution").innerHTML = fullMode
        ? steps.map(s =>
            `<div class="step-content">${s}</div>`
          ).join("")
        : `<div class="step-content">${steps[currentStep]}</div>`;

    if (fullMode || currentStep === steps.length - 1) {
        renderAnswer();
    } else {
        element("answer").textContent =
            "Ответ появится после завершения всех этапов.";
    }

    drawGraph();
}

function nextStep() {
    if (!game) return;

    stopAnimation();
    fullMode = false;

    if (currentStep < steps.length - 1) {
        currentStep++;
    }

    renderStep();

    if (currentStep === 2 && !game.saddle) {
        animateGraph();
    }
}

function previousStep() {
    if (!game) return;

    stopAnimation();
    fullMode = false;

    if (currentStep > 0) {
        currentStep--;
    }

    renderStep();
}

function showAllSteps() {
    if (!game) return;

    stopAnimation();

    fullMode = true;
    currentStep = steps.length - 1;

    renderStep();
}

function startAnimation() {
    if (!game) return;

    stopAnimation();

    fullMode = false;

    if (currentStep === steps.length - 1) {
        currentStep = 0;
    }

    renderStep();

    element("playButton").textContent = "Ⅱ Пауза";

    animationTimer = setInterval(() => {
        if (currentStep < steps.length - 1) {
            currentStep++;
            renderStep();

            if (currentStep === 2 && !game.saddle) {
                animateGraph();
            }
        } else {
            stopAnimation();
        }
    }, 3500);
}

function stopAnimation() {
    clearInterval(animationTimer);
    animationTimer = null;

    element("playButton").textContent = "▶ Автопоказ";
}

function toggleAnimation() {
    if (animationTimer) {
        stopAnimation();
    } else {
        startAnimation();
    }
}


// ==========================================
// 8. ВЫВОД ОПТИМАЛЬНЫХ СТРАТЕГИЙ
// ==========================================

function strategyBars(values) {
    return `<div class="strategy-bars">
        ${values.map((p, i) =>
            p > EPS
                ? `<div style="
                    width:${p * 100}%;
                    background:${colors[i % colors.length]}
                  "></div>`
                : ""
        ).join("")}
    </div>`;
}

function renderAnswer() {
    if (!game) return;

    element("answer").innerHTML = `
        <div class="answer-card">
            <span class="muted">Первый игрок</span>
            <strong>x* = ${vector(game.x)}</strong>
            ${strategyBars(game.x)}
        </div>

        <div class="answer-card">
            <span class="muted">Второй игрок</span>
            <strong>y* = ${vector(game.y)}</strong>
            ${strategyBars(game.y)}
        </div>

        <div class="answer-card">
            <span class="muted">Цена игры</span>
            <strong class="price">${fraction(game.v)}</strong>
            <small>≈ ${game.v.toFixed(4)}</small>
        </div>

        <p class="${game.correct ? "success" : "error"}">
            ${game.correct
                ? "✓ Решение проверено"
                : "Проверьте точность вычислений"}
        </p>
    `;
}


// ==========================================
// 9. ИНТЕРАКТИВНЫЕ ВЕРОЯТНОСТИ
// ==========================================

function changeProbability(value) {
    if (!game) return;

    probability = Number(value);

    updateProbability();
    drawGraph();
}

function updateProbability() {
    if (!game) return;

    const p = probability;

    element("probabilityValue").textContent = p.toFixed(3);

    element("probabilityFirst").style.width =
        (p * 100) + "%";

    element("probabilitySecond").style.width =
        ((1 - p) * 100) + "%";

    element("firstLabel").textContent =
        `${game.variable} = ${(p * 100).toFixed(1)}%`;

    element("secondLabel").textContent =
        `${game.second} = ${((1 - p) * 100).toFixed(1)}%`;

    const currentBoundary = boundary(
        game.lines, p, game.isLower
    );

    element("liveValues").innerHTML =
        game.lines.map(line => {
            const value = lineValue(line, p);

            const active =
                Math.abs(value - currentBoundary) < EPS;

            return `
                <div class="live-card ${active ? "active" : ""}">
                    <small>${line.name}</small>

                    <strong style="color:${line.color}">
                        ${value.toFixed(3)}
                    </strong>

                    <small>
                        ${active ? "На границе" : "Выигрыш"}
                    </small>
                </div>
            `;
        }).join("");
}

function goToOptimum() {
    if (!game) return;

    stopAnimation();

    probability = game.t;

    element("probability").value = probability;

    if (!game.saddle && currentStep < 4) {
        currentStep = 4;
        renderStep();
    }

    updateProbability();
    drawGraph();
}


// ==========================================
// 10. УПРАВЛЕНИЕ ВИДИМОСТЬЮ ПРЯМЫХ
// ==========================================

function createLegend() {
    const legend = element("legend");
    legend.innerHTML = "";

    game.lines.forEach((line, i) => {
        const label = document.createElement("label");
        const checkbox = document.createElement("input");

        checkbox.type = "checkbox";
        checkbox.checked = true;

        checkbox.onchange = () => {
            visibleLines[i] = checkbox.checked;
            drawGraph();
        };

        const text = document.createElement("span");
        text.textContent = line.name;
        text.style.color = line.color;

        label.appendChild(checkbox);
        label.appendChild(text);
        legend.appendChild(label);
    });

    const description = document.createElement("span");

    description.className = "success";

    description.textContent = game.isLower
        ? "━ Нижняя граница"
        : "━ Верхняя граница";

    legend.appendChild(description);
}


// ==========================================
// 11. ПОСТРОЕНИЕ ГРАФИКА
// ==========================================

function drawGraph(animation = 1) {
    const W = canvas.width;
    const H = canvas.height;

    ctx.clearRect(0, 0, W, H);

    ctx.fillStyle = color("--graph");
    ctx.fillRect(0, 0, W, H);

    if (!game) {
        ctx.fillStyle = color("--muted");
        ctx.font = "18px Arial";
        ctx.textAlign = "center";

        ctx.fillText(
            "График появится после запуска решения",
            W / 2, H / 2
        );

        return;
    }

    const g = game;

    const left = 85;
    const right = W - 85;
    const top = 45;
    const bottom = H - 65;

    const values = g.lines.flatMap(line => [
        line.a, line.b
    ]);

    let minV = Math.min(0, ...values);
    let maxV = Math.max(0, ...values);

    if (Math.abs(maxV - minV) < EPS) {
        maxV = minV + 1;
    }

    const padding = (maxV - minV) * 0.1;

    minV -= padding;
    maxV += padding;

    function X(t) {
        return left + t * (right - left);
    }

    function Y(value) {
        return bottom -
            (value - minV) / (maxV - minV) *
            (bottom - top);
    }

    graphCoordinates = {
        left, right, top, bottom,
        minV, maxV, X, Y
    };

    // Координатная сетка

    ctx.font = "13px Arial";

    for (let i = 0; i <= 10; i++) {
        const value = minV + (maxV - minV) * i / 10;
        const y = Y(value);

        ctx.strokeStyle = color("--grid");
        ctx.lineWidth = 1;

        ctx.beginPath();
        ctx.moveTo(left, y);
        ctx.lineTo(right, y);
        ctx.stroke();

        ctx.fillStyle = color("--muted");
        ctx.textAlign = "right";

        ctx.fillText(
            Number(value.toFixed(2)),
            left - 12, y + 4
        );
    }

    for (let i = 0; i <= 10; i++) {
        const t = i / 10;

        ctx.strokeStyle = color("--grid");

        ctx.beginPath();
        ctx.moveTo(X(t), top);
        ctx.lineTo(X(t), bottom);
        ctx.stroke();

        ctx.fillStyle = color("--muted");
        ctx.textAlign = "center";

        ctx.fillText(
            t.toFixed(1),
            X(t), bottom + 22
        );
    }

    // Оси координат

    ctx.strokeStyle = color("--muted");
    ctx.lineWidth = 1.5;

    ctx.beginPath();
    ctx.moveTo(left, top - 15);
    ctx.lineTo(left, bottom);

    ctx.moveTo(right, top - 15);
    ctx.lineTo(right, bottom);

    ctx.moveTo(left, Y(0));
    ctx.lineTo(right + 20, Y(0));

    ctx.stroke();

    ctx.fillStyle = color("--text");

    ctx.fillText(g.name, left - 25, top - 15);
    ctx.fillText(g.variable, right + 25, bottom + 22);

    // Отображение зависит от текущего этапа

    const showLines =
        fullMode || currentStep >= 2 || g.saddle;

    const showBoundary =
        fullMode || currentStep >= 3 || g.saddle;

    const showOptimum =
        fullMode || currentStep >= 4 || g.saddle;

    // Построение цветных прямых

    if (showLines) {
        g.lines.forEach((line, i) => {
            if (!visibleLines[i]) return;

            // Прямые появляются последовательно

            const progress = Math.max(
                0,
                Math.min(
                    1,
                    animation * g.lines.length - i
                )
            );

            ctx.strokeStyle = line.color;
            ctx.lineWidth = 2.5;

            ctx.beginPath();
            ctx.moveTo(X(0), Y(line.b));

            ctx.lineTo(
                X(progress),
                Y(lineValue(line, progress))
            );

            ctx.stroke();

            if (progress === 1) {
                ctx.fillStyle = line.color;
                ctx.textAlign = "left";

                ctx.fillText(
                    line.name,
                    right + 8,
                    Y(line.a) - 5
                );
            }
        });
    }

    // Построение нижней или верхней границы

    if (showBoundary && animation >= 1) {

        ctx.strokeStyle = color("--green");
        ctx.lineWidth = 5;
        ctx.lineJoin = "round";

        ctx.shadowColor = color("--green");
        ctx.shadowBlur = 10;

        ctx.beginPath();

        g.points.forEach((t, i) => {
            const v = boundary(g.lines, t, g.isLower);

            if (i === 0) {
                ctx.moveTo(X(t), Y(v));
            } else {
                ctx.lineTo(X(t), Y(v));
            }
        });

        ctx.stroke();
        ctx.shadowBlur = 0;
    }

    // Вертикальная линия текущей вероятности

    if (showLines && animation >= 1) {
        ctx.strokeStyle = color("--muted");
        ctx.lineWidth = 1.5;
        ctx.setLineDash([5, 5]);

        ctx.beginPath();
        ctx.moveTo(X(probability), top);
        ctx.lineTo(X(probability), bottom);
        ctx.stroke();

        ctx.setLineDash([]);

        // Точки на прямых при выбранной вероятности

        g.lines.forEach((line, i) => {
            if (!visibleLines[i]) return;

            ctx.fillStyle = line.color;

            ctx.beginPath();
            ctx.arc(
                X(probability),
                Y(lineValue(line, probability)),
                5, 0, Math.PI * 2
            );
            ctx.fill();
        });
    }

    // Оптимальная точка

    if (showOptimum && animation >= 1) {
        const px = X(g.t);
        const py = Y(g.v);

        ctx.strokeStyle = color("--green");
        ctx.lineWidth = 1.5;
        ctx.setLineDash([6, 5]);

        ctx.beginPath();
        ctx.moveTo(left, py);
        ctx.lineTo(px, py);
        ctx.lineTo(px, Y(0));
        ctx.stroke();

        ctx.setLineDash([]);

        ctx.fillStyle = color("--green");

        ctx.globalAlpha = 0.15;

        ctx.beginPath();
        ctx.arc(px, py, 18, 0, Math.PI * 2);
        ctx.fill();

        ctx.globalAlpha = 1;

        ctx.beginPath();
        ctx.arc(px, py, 7, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = color("--text");
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.font = "bold 15px Arial";
        ctx.textAlign = g.t > 0.75 ? "right" : "left";

        ctx.fillText(
            `M* (${fraction(g.t)}; ${fraction(g.v)})`,
            px + (g.t > 0.75 ? -12 : 12),
            py - 18
        );
    }
}


// ==========================================
// 12. АНИМАЦИЯ ПОСТРОЕНИЯ ПРЯМЫХ
// ==========================================

function animateGraph() {
    cancelAnimationFrame(animationFrame);

    const start = performance.now();
    const duration = 1200;

    function frame(now) {
        if (!game) return;

        const progress = Math.min(
            1, (now - start) / duration
        );

        drawGraph(progress);

        if (progress < 1) {
            animationFrame = requestAnimationFrame(frame);
        }
    }

    animationFrame = requestAnimationFrame(frame);
}


// ==========================================
// 13. ВЗАИМОДЕЙСТВИЕ С ГРАФИКОМ
// ==========================================

// Всплывающая подсказка при наведении

canvas.addEventListener("mousemove", event => {
    if (!game || !graphCoordinates) return;

    if (!fullMode && currentStep < 2 && !game.saddle) {
        return;
    }

    const rect = canvas.getBoundingClientRect();

    const mouseX =
        (event.clientX - rect.left) *
        canvas.width / rect.width;

    const mouseY =
        (event.clientY - rect.top) *
        canvas.height / rect.height;

    const c = graphCoordinates;

    const t = (mouseX - c.left) / (c.right - c.left);

    const tooltip = element("tooltip");

    if (t < 0 || t > 1 ||
        mouseY < c.top || mouseY > c.bottom) {

        tooltip.style.display = "none";
        return;
    }

    let selectedT = t;

    // Приближение к точке пересечения

    for (const point of game.points) {
        if (Math.abs(c.X(point) - mouseX) < 9) {
            selectedT = point;
            break;
        }
    }

    let html =
        `<b>${game.variable} = ${fraction(selectedT)}</b><br>`;

    game.lines.forEach((line, i) => {
        if (!visibleLines[i]) return;

        html += `
            <span style="color:${line.color}">
                ${line.name} =
                ${fraction(lineValue(line, selectedT))}
            </span><br>
        `;
    });

    html += `<b>Граница =
        ${fraction(boundary(
            game.lines,
            selectedT,
            game.isLower
        ))}
    </b>`;

    tooltip.innerHTML = html;
    tooltip.style.display = "block";

    tooltip.style.left = Math.max(
        0,
        Math.min(
            event.clientX - rect.left + 12,
            rect.width - tooltip.offsetWidth - 8
        )
    ) + "px";

    tooltip.style.top = Math.max(
        0,
        Math.min(
            event.clientY - rect.top + 12,
            rect.height - tooltip.offsetHeight - 8
        )
    ) + "px";
});

canvas.addEventListener("mouseleave", () => {
    element("tooltip").style.display = "none";
});

// При клике на график изменяем вероятность

canvas.addEventListener("click", event => {
    if (!game || !graphCoordinates) return;

    if (!fullMode && currentStep < 2 && !game.saddle) {
        return;
    }

    const rect = canvas.getBoundingClientRect();

    const mouseX =
        (event.clientX - rect.left) *
        canvas.width / rect.width;

    const c = graphCoordinates;

    let t = (mouseX - c.left) / (c.right - c.left);

    t = Math.max(0, Math.min(1, t));

    probability = t;

    element("probability").value = t;

    updateProbability();
    drawGraph();
});


// ==========================================
// 14. НАЧАЛЬНОЕ СОСТОЯНИЕ
// ==========================================

loadExample(32);
