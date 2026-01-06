import { useEffect, useMemo, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";

const API_BASE = "/api/transactions/";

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

type FormState = {
  date: string;
  category: string;
  amount: string;
  memo: string;
  entryType: EntryType;
};

const emptyForm: FormState = {
  date: "",
  category: "",
  amount: "",
  memo: "",
  entryType: "expense",
};

const getToday = () => {
  const now = new Date();
  const offset = now.getTimezoneOffset();
  const local = new Date(now.getTime() - offset * 60000);
  return local.toISOString().slice(0, 10);
};

const getCurrentYear = () => String(new Date().getFullYear());

export default function App() {
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [form, setForm] = useState<FormState>({ ...emptyForm, date: getToday() });
  const [editing, setEditing] = useState<Transaction | null>(null);
  const [view, setView] = useState<ViewMode>("form");
  const [listFilter, setListFilter] = useState<ListFilter>("all");
  const [listYear, setListYear] = useState("");
  const [listMonth, setListMonth] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();

    const load = async () => {
      setLoading(true);
      setError("");
      try {
        const response = await fetch(API_BASE, { signal: controller.signal });
        if (!response.ok) {
          throw new Error(`読み込みに失敗しました (${response.status})`);
        }
        const data = (await response.json()) as Transaction[];
        setTransactions(data);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        setError(
          err instanceof Error ? err.message : "読み込みに失敗しました"
        );
      } finally {
        setLoading(false);
      }
    };

    load();
    return () => controller.abort();
  }, []);

  const total = useMemo(
    () =>
      transactions.reduce(
        (sum, item) => sum + Number(item.amount || 0),
        0
      ),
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

  const updateForm = (event: ChangeEvent<HTMLInputElement>) => {
    const { name, value } = event.target;
    setForm((prev) => ({ ...prev, [name]: value }));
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
    setError("");
  };

  const resetForm = () => {
    setForm({ ...emptyForm, date: getToday() });
    setEditing(null);
  };

  const errorMessages: Record<string, string> = {
    "date, category, and amount are required": "日付・カテゴリ・金額は必須です。",
    "date must be YYYY-MM-DD": "日付の形式が正しくありません。",
    "amount must be a number": "金額は数値で入力してください。",
    "Invalid JSON": "送信内容が不正です。",
    "not found": "対象データが見つかりません。",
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

      if (!response.ok) {
        let message = `保存に失敗しました (${response.status})`;
        try {
          const detail = (await response.json()) as { error?: string };
          if (detail.error) {
            message = errorMessages[detail.error] ?? detail.error;
          }
        } catch {
          // Ignore JSON errors and use the default message.
        }
        throw new Error(message);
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
      setError(err instanceof Error ? err.message : "保存に失敗しました");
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

      if (!response.ok) {
        let message = `削除に失敗しました (${response.status})`;
        try {
          const detail = (await response.json()) as { error?: string };
          if (detail.error) {
            message = errorMessages[detail.error] ?? detail.error;
          }
        } catch {
          // Ignore JSON errors and use the default message.
        }
        throw new Error(message);
      }

      setTransactions((prev) => prev.filter((entry) => entry.id !== item.id));
      if (editing?.id === item.id) {
        resetForm();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "削除に失敗しました");
    }
  };

  return (
    <div className="page">
      <header className="hero">
        <div>
          <p className="eyebrow">家計簿</p>
          <h1>支出と収入をすっきり記録。</h1>
          <p className="subtext">
            入力と一覧を切り替えながら、合計をすぐに確認できます。
          </p>
        </div>
        <div className="total-card">
          <span>合計</span>
          <strong>
            {total.toLocaleString(undefined, { maximumFractionDigits: 2 })} 円
          </strong>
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
            <h2>{editing ? "編集" : "入力"}</h2>
            <span className="hint">* は必須項目です。</span>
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
              金額 (円) *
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
              <button type="submit">{editing ? "更新する" : "保存する"}</button>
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
            <h2>一覧</h2>
            <span className="hint">最新100件を表示しています。</span>
          </div>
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
            <p className="status">まだ登録がありません。</p>
          ) : filteredTransactions.length === 0 ? (
            <p className="status">該当するデータがありません。</p>
          ) : (
            <div className="list">
              {filteredTransactions.map((item) => {
                const entryType = item.amount < 0 ? "expense" : "income";
                return (
                  <article key={item.id} className="list-item">
                    <div>
                      <h3>{item.category}</h3>
                      <p className="meta">
                        {item.date} ・ {item.memo || "メモなし"}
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
        </section>
      )}
    </div>
  );
}
