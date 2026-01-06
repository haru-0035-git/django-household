## 構成

- フロントエンド：React(TypeScript)
- バックエンド：Django

## 概要

シンプルな家計簿アプリです。React で入力・一覧・合計表示を行い、Django は JSON API で登録と取得を行います。

## 起動方法

### バックエンド

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate
pip install -r requirements.txt
python manage.py migrate
python manage.py runserver
```

### フロントエンド

```powershell
cd frontend
npm install
npm run dev
```

ブラウザで `http://localhost:5173` を開きます（Vite の開発サーバーが `/api` を Django にプロキシします）。
