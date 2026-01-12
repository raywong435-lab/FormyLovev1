// app.js - 優化版

// --- 1. VIEW MODULE (處理所有 DOM 操作) ---
const view = {
    elements: {
        form: document.getElementById('loan-form'),
        resultSection: document.getElementById('result-section'),
        resultDisplay: document.getElementById('result-display'),
        inputs: {
            p: document.getElementById('p'),
            pmt: document.getElementById('pmt'),
            n: document.getElementById('n'),
            repaid_n: document.getElementById('repaid_n'),
            rate: document.getElementById('rate'),
        },
    },

    getSanitizedInputs() {
        const values = {};
        for (const key in this.elements.inputs) {
            const val = this.elements.inputs[key].value.trim();
            values[key] = val === '' ? null : Number(val);
        }
        return values;
    },

    renderResults(data) {
        if (!data) {
            this.elements.resultSection.style.display = 'none';
            return;
        }
        const nfCurrency = new Intl.NumberFormat('zh-HK', { style: 'currency', currency: 'HKD', maximumFractionDigits: 0 });
        const formatPct = (x) => !Number.isFinite(x) ? '—' : (x * 100).toFixed(2) + '%';

        this.elements.resultDisplay.innerHTML = `
            <div class="result-item">
                <span>推算年利率 (有效)</span>
                <span class="important">${formatPct(data.earEffective)}</span>
            </div>
            <div class="result-item">
                <span>剩餘期數</span>
                <span>${data.remainN} 期</span>
            </div>
            <div class="result-item">
                <span>結欠本金 (估算)</span>
                <span>${nfCurrency.format(Math.max(0, Math.round(data.balance)))}</span>
            </div>
            <div class="result-item">
                <span>已還利息 (估算)</span>
                <span>${nfCurrency.format(Math.round(data.paidInterest))}</span>
            </div>
        `;
        this.elements.resultSection.style.display = 'block';
    },

    displayError(fieldKey, message) {
        const inputEl = this.elements.inputs[fieldKey];
        const errorEl = document.getElementById(`${fieldKey}-error`);
        if (inputEl && errorEl) {
            inputEl.classList.add('is-invalid');
            errorEl.textContent = message;
        }
    },

    clearError(fieldKey) {
        const inputEl = this.elements.inputs[fieldKey];
        const errorEl = document.getElementById(`${fieldKey}-error`);
        if (inputEl && errorEl) {
            inputEl.classList.remove('is-invalid');
            errorEl.textContent = '';
        }
    },

    reset() {
        this.elements.form.reset();
        this.renderResults(null);
        for (const key in this.elements.inputs) {
            this.clearError(key);
        }
    }
};

// --- 2. MODEL MODULE (處理所有核心計算邏輯) ---
const model = {
    paymentFromRate(P, r, N) {
        if (Math.abs(r) < 1e-12) return P / N;
        return (P * r) / (1 - Math.pow(1 + r, -N));
    },

    solveMonthlyRate(P, PMT, N) {
        if (PMT <= P / N + 1e-9) return 0;
        let low = 0, high = 1, guard = 0;
        while (this.paymentFromRate(P, high, N) < PMT && guard < 50) {
            high *= 2;
            guard++;
        }
        if (this.paymentFromRate(P, high, N) < PMT) return NaN;
        for (let i = 0; i < 100; i++) {
            const mid = (low + high) / 2;
            if (this.paymentFromRate(P, mid, N) >= PMT) high = mid;
            else low = mid;
        }
        return (low + high) / 2;
    },

    calculate(inputs) {
        const { p, pmt, n, repaid_n, rate } = inputs;
        if (p === null || pmt === null || n === null) return null;
        if (p <= 0 || pmt <= 0 || n <= 0) return null;

        const K = repaid_n === null ? 0 : repaid_n;
        if (K < 0 || K > n) return null;

        let monthlyRate;
        if (rate !== null && rate >= 0) {
            monthlyRate = rate / 100 / 12;
        } else {
            monthlyRate = this.solveMonthlyRate(p, pmt, n);
            if (isNaN(monthlyRate)) return null;
        }

        const remainN = n - K;
        const balance = Math.abs(monthlyRate) < 1e-12
            ? pmt * remainN
            : pmt * (1 - Math.pow(1 + monthlyRate, -remainN)) / monthlyRate;
        
        const paidPrincipal = p - balance;
        const paidInterest = (pmt * K) - paidPrincipal;
        const earEffective = Math.pow(1 + monthlyRate, 12) - 1;

        return { earEffective, remainN, balance, paidInterest };
    }
};

// --- 3. CONTROLLER MODULE (連接 View 和 Model) ---
const controller = {
    init() {
        // 註冊 Service Worker
        if ('serviceWorker' in navigator) {
            window.addEventListener('load', () => {
                navigator.serviceWorker.register('/FormyLovev1/sw.js')
                    .then(reg => console.log('Service Worker 註冊成功:', reg.scope))
                    .catch(err => console.log('Service Worker 註冊失敗:', err));
            });
        }
        
        // 綁定事件監聽
        view.elements.form.addEventListener('input', this.handleInput.bind(this));
        view.elements.form.addEventListener('reset', () => view.reset());
    },

    handleInput() {
        this.validateAllFields();
        const inputs = view.getSanitizedInputs();
        const results = model.calculate(inputs);
        view.renderResults(results);
    },

    validateField(key) {
        const el = view.elements.inputs[key];
        const validity = el.checkValidity();
        if (validity) {
            view.clearError(key);
        } else {
            view.displayError(key, el.validationMessage);
        }
        return validity;
    },

    validateAllFields() {
        let allValid = true;
        for (const key in view.elements.inputs) {
            if (!this.validateField(key)) {
                allValid = false;
            }
        }
        return allValid;
    }
};

// --- 啟動應用程式 ---
controller.init();
