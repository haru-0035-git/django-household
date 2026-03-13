import { useEffect, useMemo, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";

const API_BASE = "/api/transactions/";
const SESSION_API = "/api/session/";
const LOGIN_API = "/api/login/";
const LOGOUT_API = "/api/logout/";

type Transaction = {
  id: number;
  date: string;
  category: string;
  amount: number;
  memo: string;
  created_at: string;
};

type EntryType = "expense" | "income";
type ViewMode = "form" | "list";
type ListFilter = "all" | "expense" | "income";
type PageMode = "ledger" | "guide";

type FormState = {
  date: string;
  category: string;
  amount: string;
  memo: string;
  entryType: EntryType;
};

type LoginFormState = {
  username: string;
  password: string;
};

type SessionResponse = {
  authenticated: boolean;
  username?: string;
};

const emptyForm: FormState = {
  date: "",
  category: "",
  amount: "",
  memo: "",
  entryType: "expense",
};

const emptyLoginForm: LoginFormState = {
  username: "",
  password: "",
};

const errorMessages: Record<string, string> = {
  "date, category, and amount are required": "日付・カテゴリ・金額は必須です。",
  "date must be YYYY-MM-DD": "日付は YYYY-MM-DD 形式で入力してください。",
  "amount must be a number": "金額は数値で入力してください。",
  "Invalid JSON": "送信内容の形式が正しくありません。",
  "not found": "対象のデータが見つかりません。",
  "authentication required":
    "セッションの有効期限が切れました。もう一度ログインしてください。",
};

const authErrorMessages: Record<string, string> = {
  "username and password are required":
    "ユーザー名とパスワードを入力してください。",
  "invalid credentials": "ユーザー名またはパスワードが正しくありません。",
  "authentication required": "ログインが必要です。",
};

const getToday = () => {
  const now = new Date();
  const offset = now.getTimezoneOffset();
  const local = new Date(now.getTime() - offset * 60000);
  return local.toISOString().slice(0, 10);
};

const getCurrentYear = () => String(new Date().getFullYear());

const formatYen = (value: number) =>
  `${value.toLocaleString(undefined, { maximumFractionDigits: 2 })} 円`;

const getErrorMessage = async (
  response: Response,
  fallback: string,
  messages: Record<string, string>
) => {
  try {
    const detail = (await response.json()) as { error?: string };
    if (detail.error) {
      return messages[detail.error] ?? detail.error;
    }
  } catch {
    // Ignore JSON parsing failures and use the fallback.
  }
  return fallback;
};

export default function App() {
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [form, setForm] = useState<FormState>({ ...emptyForm, date: getToday() });
  const [editing, setEditing] = useState<Transaction | null>(null);
  const [view, setView] = useState<ViewMode>("form");
  const [page, setPage] = useState<PageMode>("ledger");
  const [listFilter, setListFilter] = useState<ListFilter>("all");
  const [listYear, setListYear] = useState("");
  const [listMonth, setListMonth] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [authLoading, setAuthLoading] = useState(true);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [username, setUsername] = useState("");
  const [loginForm, setLoginForm] = useState<LoginFormState>(emptyLoginForm);
  const [authError, setAuthError] = useState("");

  const resetForm = () => {
    setForm({ ...emptyForm, date: getToday() });
    setEditing(null);
  };

  const clearSession = (message = "") => {
    setIsAuthenticated(false);
    setUsername("");
    setTransactions([]);
    setView("form");
    setPage("ledger");
    setListFilter("all");
    setListYear("");
    setListMonth("");
    resetForm();
    setError("");
    setAuthError(message);
  };

  const loadTransactions = async (signal?: AbortSignal) => {
    setLoading(true);
    setError("");

    try {
      const response = await fetch(API_BASE, { signal });
      if (response.status === 401) {
        clearSession(errorMessages["authentication required"]);
        return;
      }
      if (!response.ok) {
        throw new Error(`一覧の読み込みに失敗しました (${response.status})`);
      }

      const data = (await response.json()) as Transaction[];
      setTransactions(data);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return;
      }
      setError(
        err instanceof Error
          ? err.message
          : "一覧の読み込みに失敗しました。"
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const controller = new AbortController();

    const initialize = async () => {
      setAuthLoading(true);
      setAuthError("");

      try {
        const response = await fetch(SESSION_API, { signal: controller.signal });
        if (!response.ok) {
          throw new Error(`認証状態の確認に失敗しました (${response.status})`);
        }

        const session = (await response.json()) as SessionResponse;
        if (!session.authenticated) {
          clearSession();
          return;
        }

        setIsAuthenticated(true);
        setUsername(session.username ?? "");
        await loadTransactions(controller.signal);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        setAuthError(
          err instanceof Error
            ? err.message
            : "認証状態の確認に失敗しました。"
        );
      } finally {
        setAuthLoading(false);
      }
    };

    initialize();
    return () => controller.abort();
  }, []);

  const total = useMemo(
    () => transactions.reduce((sum, item) => sum + Number(item.amount || 0), 0),
    [transactions]
  );

  const filteredTransactions = useMemo(() => {
    let filtered = transactions;
    if (listFilter !== "all") {
      const wantsExpense = listFilter === "expense";
      filtered = filtered.filter((item) =>
        wantsExpense ? item.amount < 0 : item.amount >= 0
      );
    }
    if (listYear) {
      filtered = filtered.filter((item) => item.date.startsWith(listYear));
      if (listMonth) {
        const monthPrefix = `${listYear}-${listMonth}`;
        filtered = filtered.filter((item) => item.date.startsWith(monthPrefix));
      }
    }
    return filtered;
  }, [listFilter, listMonth, listYear, transactions]);

  const summary = useMemo(() => {
    return filteredTransactions.reduce(
      (acc, item) => {
        const amount = Number(item.amount || 0);
        if (amount < 0) {
          acc.expense += Math.abs(amount);
        } else {
          acc.income += amount;
        }
        return acc;
      },
      { income: 0, expense: 0 }
    );
  }, [filteredTransactions]);

  const chartData = useMemo(() => {
    const expenseByCategory = new Map<string, number>();

    filteredTransactions.forEach((item) => {
      const amount = Number(item.amount || 0);
      if (amount >= 0) {
        return;
      }

      const current = expenseByCategory.get(item.category) ?? 0;
      expenseByCategory.set(item.category, current + Math.abs(amount));
    });

    const items = [...expenseByCategory.entries()]
      .map(([category, amount]) => ({ category, amount }))
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 5);

    const maxAmount = items[0]?.amount ?? 0;

    return items.map((item) => ({
      ...item,
      percent: maxAmount > 0 ? (item.amount / maxAmount) * 100 : 0,
    }));
  }, [filteredTransactions]);

  const updateForm = (event: ChangeEvent<HTMLInputElement>) => {
    const { name, value } = event.target;
    setForm((prev) => ({ ...prev, [name]: value }));
  };

  const updateLoginForm = (event: ChangeEvent<HTMLInputElement>) => {
    const { name, value } = event.target;
    setLoginForm((prev) => ({ ...prev, [name]: value }));
  };

  const startEdit = (item: Transaction) => {
    const entryType: EntryType = item.amount < 0 ? "expense" : "income";
    setForm({
      date: item.date,
      category: item.category,
      amount: String(Math.abs(Number(item.amount))),
      memo: item.memo,
      entryType,
    });
    setEditing(item);
    setView("form");
    setPage("ledger");
    setError("");
  };

  const submitLogin = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setAuthError("");

    try {
      const response = await fetch(LOGIN_API, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(loginForm),
      });

      if (!response.ok) {
        throw new Error(
          await getErrorMessage(response, "ログインに失敗しました。", authErrorMessages)
        );
      }

      const session = (await response.json()) as SessionResponse;
      setIsAuthenticated(true);
      setUsername(session.username ?? loginForm.username);
      setLoginForm((prev) => ({ ...prev, password: "" }));
      await loadTransactions();
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : "ログインに失敗しました。"
      );
    }
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");

    if (!form.date || !form.category || !form.amount) {
      setError("日付・カテゴリ・金額は必須です。");
      return;
    }

    const amountValue = Number(form.amount);
    const signedAmount =
      form.entryType === "expense" ? -Math.abs(amountValue) : Math.abs(amountValue);

    const payload = {
      date: form.date,
      category: form.category,
      amount: signedAmount,
      memo: form.memo,
    };

    try {
      const target = editing ? `${API_BASE}${editing.id}/` : API_BASE;
      const response = await fetch(target, {
        method: editing ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (response.status === 401) {
        clearSession(errorMessages["authentication required"]);
        return;
      }

      if (!response.ok) {
        throw new Error(
          await getErrorMessage(
            response,
            `保存に失敗しました (${response.status})`,
            errorMessages
          )
        );
      }

      const saved = (await response.json()) as Transaction;
      if (editing) {
        setTransactions((prev) =>
          prev.map((item) => (item.id === saved.id ? saved : item))
        );
        resetForm();
        setView("list");
      } else {
        setTransactions((prev) => [saved, ...prev]);
        resetForm();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "保存に失敗しました。");
    }
  };

  const deleteItem = async (item: Transaction) => {
    if (!window.confirm(`「${item.category}」を削除しますか？`)) {
      return;
    }

    setError("");
    try {
      const response = await fetch(`${API_BASE}${item.id}/`, {
        method: "DELETE",
      });

      if (response.status === 401) {
        clearSession(errorMessages["authentication required"]);
        return;
      }

      if (!response.ok) {
        throw new Error(
          await getErrorMessage(
            response,
            `削除に失敗しました (${response.status})`,
            errorMessages
          )
        );
      }

      setTransactions((prev) => prev.filter((entry) => entry.id !== item.id));
      if (editing?.id === item.id) {
        resetForm();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "削除に失敗しました。");
    }
  };

  const handleLogout = async () => {
    setError("");
    try {
      const response = await fetch(LOGOUT_API, { method: "POST" });
      if (!response.ok) {
        throw new Error(`ログアウトに失敗しました (${response.status})`);
      }
      clearSession();
      setLoginForm((prev) => ({ ...prev, password: "" }));
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "ログアウトに失敗しました。"
      );
    }
  };

  if (authLoading) {
    return (
      <div className="page auth-page">
        <section className="card auth-card">
          <p className="status">認証状態を確認しています...</p>
        </section>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="page auth-page">
        <section className="card auth-card">
          <p className="eyebrow">Private Ledger</p>
          <h1>ログインして家計簿を開く</h1>
          <p className="subtext auth-note">
            サインアップはありません。設定済みの自分用アカウントでログインします。
          </p>
          <form className="form auth-form" onSubmit={submitLogin}>
            <label>
              ユーザー名
              <input
                type="text"
                name="username"
                autoComplete="username"
                value={loginForm.username}
                onChange={updateLoginForm}
                required
              />
            </label>
            <label>
              パスワード
              <input
                type="password"
                name="password"
                autoComplete="current-password"
                value={loginForm.password}
                onChange={updateLoginForm}
                required
              />
            </label>
            <button type="submit">ログイン</button>
          </form>
          {authError ? <p className="error">{authError}</p> : null}
        </section>
      </div>
    );
  }

  return (
    <div className="page">
      <header className="topbar">
        <div className="brand-block">
          <p className="eyebrow">家計簿</p>
          <h1 className="app-title">自分専用の家計簿</h1>
        </div>
        <div className="topbar-actions">
          <nav className="menu-tabs" aria-label="メニュー">
            <button
              type="button"
              className={page === "ledger" ? "active" : ""}
              onClick={() => setPage("ledger")}
            >
              家計簿
            </button>
            <button
              type="button"
              className={page === "guide" ? "active" : ""}
              onClick={() => setPage("guide")}
            >
              概要・使い方
            </button>
          </nav>
          <div className="hero-actions">
            <span className="session-chip">{username} でログイン中</span>
            <button type="button" className="ghost" onClick={handleLogout}>
              ログアウト
            </button>
          </div>
        </div>
      </header>

      {page === "guide" ? (
        <section className="guide-layout">
          <article className="card guide-hero">
            <p className="eyebrow">概要</p>
            <h2>収支の記録と確認をひとつにまとめた家計簿です。</h2>
            <p className="subtext">
              このアプリは自分専用の家計簿として作られていて、ログイン後に支出・収入の登録、
              一覧確認、カテゴリ別の支出傾向の確認ができます。
            </p>
          </article>

          <div className="guide-grid">
            <article className="card guide-card">
              <h3>できること</h3>
              <ul className="guide-list">
                <li>支出と収入を日付付きで登録する</li>
                <li>登録済みデータを編集・削除する</li>
                <li>年・月・種別で一覧を絞り込む</li>
                <li>カテゴリ別の支出グラフで傾向を見る</li>
              </ul>
            </article>

            <article className="card guide-card">
              <h3>使い方</h3>
              <ol className="guide-list ordered">
                <li>「入力」タブで日付、カテゴリ、種別、金額を入れる</li>
                <li>保存すると一覧に追加される</li>
                <li>「一覧」タブでフィルタや月指定を使って見返す</li>
                <li>必要なら編集・削除ボタンで内容を更新する</li>
              </ol>
            </article>

            <article className="card guide-card">
              <h3>グラフについて</h3>
              <p>
                一覧画面では、現在の絞り込み条件に対して支出カテゴリ上位 5 件を棒グラフで表示します。
                月ごとや支出だけに絞ると、どこにお金を使っているか見やすくなります。
              </p>
            </article>

            <article className="card guide-card">
              <h3>おすすめの見方</h3>
              <p>
                まず一覧で対象の年や月を指定し、そのあとグラフと合計カードを見ると、
                収支のバランスと支出の偏りをまとめて確認できます。
              </p>
            </article>
          </div>
        </section>
      ) : (
        <>
          <header className="hero">
            <div>
              <p className="eyebrow">ダッシュボード</p>
              <h2>支出と収入を、すっきり見える化。</h2>
              <p className="subtext">
                入力・一覧・グラフを切り替えながら、今の収支をすばやく確認できます。
              </p>
            </div>
            <div className="hero-side">
              <div className="total-card">
                <span>合計残高</span>
                <strong>{formatYen(total)}</strong>
              </div>
            </div>
          </header>

          <div className="view-tabs">
            <button
              type="button"
              className={view === "form" ? "active" : ""}
              onClick={() => setView("form")}
            >
              入力
            </button>
            <button
              type="button"
              className={view === "list" ? "active" : ""}
              onClick={() => setView("list")}
            >
              一覧
            </button>
          </div>

          {view === "form" ? (
            <section className="card">
              <div className="card-header">
                <h2>{editing ? "記録を編集" : "新しく記録"}</h2>
                <span className="hint">* の項目は必須です。</span>
              </div>
              <form onSubmit={submit} className="form">
                <label>
                  日付 *
                  <input
                    type="date"
                    name="date"
                    value={form.date}
                    onChange={updateForm}
                    required
                  />
                </label>
                <label>
                  カテゴリ *
                  <input
                    type="text"
                    name="category"
                    placeholder="食費"
                    value={form.category}
                    onChange={updateForm}
                    required
                  />
                </label>
                <div className="field">
                  <span>種別 *</span>
                  <div className="toggle-group">
                    <label className="toggle-option">
                      <input
                        type="radio"
                        name="entryType"
                        value="expense"
                        checked={form.entryType === "expense"}
                        onChange={updateForm}
                      />
                      <span>支出</span>
                    </label>
                    <label className="toggle-option">
                      <input
                        type="radio"
                        name="entryType"
                        value="income"
                        checked={form.entryType === "income"}
                        onChange={updateForm}
                      />
                      <span>収入</span>
                    </label>
                  </div>
                </div>
                <label>
                  金額 *
                  <input
                    type="number"
                    min="0"
                    name="amount"
                    step="0.01"
                    placeholder="1200"
                    value={form.amount}
                    onChange={updateForm}
                    required
                  />
                </label>
                <label>
                  メモ
                  <input
                    type="text"
                    name="memo"
                    placeholder="任意"
                    value={form.memo}
                    onChange={updateForm}
                  />
                </label>
                <div className="form-actions">
                  <button type="submit">
                    {editing ? "更新する" : "保存する"}
                  </button>
                  {editing ? (
                    <button type="button" className="ghost" onClick={resetForm}>
                      キャンセル
                    </button>
                  ) : null}
                </div>
              </form>
              {error ? <p className="error">{error}</p> : null}
            </section>
          ) : (
            <section className="card">
              <div className="card-header">
                <h2>記録一覧</h2>
                <span className="hint">最新 100 件を表示しています。</span>
              </div>

              <div className="analytics-grid">
                <article className="analytics-card">
                  <span>収入合計</span>
                  <strong className="income-text">{formatYen(summary.income)}</strong>
                </article>
                <article className="analytics-card">
                  <span>支出合計</span>
                  <strong className="expense-text">{formatYen(summary.expense)}</strong>
                </article>
                <article className="analytics-card balance">
                  <span>差し引き</span>
                  <strong>{formatYen(summary.income - summary.expense)}</strong>
                </article>
              </div>

              <section className="chart-card">
                <div className="chart-header">
                  <div>
                    <h3>カテゴリ別支出</h3>
                    <p>現在の絞り込み条件に対する上位 5 件です。</p>
                  </div>
                </div>
                {chartData.length === 0 ? (
                  <p className="status">支出データがまだありません。</p>
                ) : (
                  <div className="bar-chart">
                    {chartData.map((item) => (
                      <div key={item.category} className="bar-row">
                        <div className="bar-labels">
                          <span>{item.category}</span>
                          <strong>{formatYen(item.amount)}</strong>
                        </div>
                        <div className="bar-track">
                          <div
                            className="bar-fill"
                            style={{ width: `${Math.max(item.percent, 8)}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <div className="filter-tabs">
                <button
                  type="button"
                  className={listFilter === "all" ? "active" : ""}
                  onClick={() => setListFilter("all")}
                >
                  すべて
                </button>
                <button
                  type="button"
                  className={listFilter === "expense" ? "active" : ""}
                  onClick={() => setListFilter("expense")}
                >
                  支出
                </button>
                <button
                  type="button"
                  className={listFilter === "income" ? "active" : ""}
                  onClick={() => setListFilter("income")}
                >
                  収入
                </button>
              </div>

              <div className="period-filter">
                <label>
                  年
                  <input
                    type="number"
                    inputMode="numeric"
                    name="listYear"
                    placeholder={getCurrentYear()}
                    value={listYear}
                    onChange={(event) => {
                      const nextYear = event.target.value;
                      setListYear(nextYear);
                      if (!nextYear) {
                        setListMonth("");
                      }
                    }}
                    onFocus={() => {
                      if (!listYear) {
                        setListYear(getCurrentYear());
                      }
                    }}
                    min="2000"
                  />
                </label>
                <label>
                  月
                  <select
                    name="listMonth"
                    value={listMonth}
                    onChange={(event) => {
                      const nextMonth = event.target.value;
                      if (nextMonth && !listYear) {
                        setListYear(getCurrentYear());
                      }
                      setListMonth(nextMonth);
                    }}
                  >
                    <option value="">すべて</option>
                    <option value="01">1月</option>
                    <option value="02">2月</option>
                    <option value="03">3月</option>
                    <option value="04">4月</option>
                    <option value="05">5月</option>
                    <option value="06">6月</option>
                    <option value="07">7月</option>
                    <option value="08">8月</option>
                    <option value="09">9月</option>
                    <option value="10">10月</option>
                    <option value="11">11月</option>
                    <option value="12">12月</option>
                  </select>
                </label>
                <button
                  type="button"
                  className="ghost"
                  onClick={() => {
                    setListYear("");
                    setListMonth("");
                  }}
                  disabled={!listYear && !listMonth}
                >
                  クリア
                </button>
              </div>

              {loading ? (
                <p className="status">読み込み中...</p>
              ) : transactions.length === 0 ? (
                <p className="status">まだ記録がありません。</p>
              ) : filteredTransactions.length === 0 ? (
                <p className="status">条件に一致するデータがありません。</p>
              ) : (
                <div className="list">
                  {filteredTransactions.map((item) => {
                    const entryType = item.amount < 0 ? "expense" : "income";
                    return (
                      <article key={item.id} className="list-item">
                        <div>
                          <h3>{item.category}</h3>
                          <p className="meta">
                            {item.date} - {item.memo || "メモなし"}
                          </p>
                        </div>
                        <div className="entry-info">
                          <span className={`badge ${entryType}`}>
                            {entryType === "expense" ? "支出" : "収入"}
                          </span>
                          <div className={`amount ${entryType}`}>
                            {Number(item.amount).toLocaleString(undefined, {
                              maximumFractionDigits: 2,
                            })}
                            <span>円</span>
                          </div>
                          <div className="entry-actions">
                            <button
                              type="button"
                              className="ghost"
                              onClick={() => startEdit(item)}
                            >
                              編集
                            </button>
                            <button
                              type="button"
                              className="ghost danger"
                              onClick={() => deleteItem(item)}
                            >
                              削除
                            </button>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
              {error ? <p className="error">{error}</p> : null}
            </section>
          )}
        </>
      )}
    </div>
  );
}
