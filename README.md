# Alex Portfolio

A responsive portfolio website with a Node.js backend for the contact form.

## Run locally

Requires Node.js 18 or newer. Start the website and backend together:

```bash
npm start
```

Then visit `http://localhost:3000`. The contact form validates and stores submissions
as newline-delimited JSON in `data/messages.jsonl` on the server. Keep that file
private; it contains personal information. The `data/` directory is git-ignored.

Run the backend tests with:

```bash
npm test
```

For deployment, use a Node.js host that supports persistent writable storage. A
static-only host such as GitHub Pages cannot run the contact API.
