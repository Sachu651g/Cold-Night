# Contributing to [Project Name]

Thank you for your interest in contributing to this project! Follow these steps to add a file or make changes to the repository.

## 1. Prerequisites
Make sure you have **Git** and **GitHub CLI (`gh`)** installed on your PC:
- Git: https://git-scm.com/downloads
- GitHub CLI: https://cli.github.com/

## 2. Fork and Clone the Repository
1. Click the **Fork** button at the top-right corner of the repository page on GitHub.
2. Open your terminal (PowerShell / Command Prompt) and clone your forked repository:

```bash
gh repo clone YOUR-USERNAME/REPOSITORY-NAME
cd REPOSITORY-NAME
```

## 3. Create a New Branch
Always create a separate branch for your changes instead of editing `main` directly:

```bash
git checkout -b add/your-feature-name
```

## 4. Add Your File or Make Changes
1. Copy or create your file inside the project folder (for example, `my_file.txt` or inside the `src/` folder).
2. Check the status of your changes:

```bash
git status
```

## 5. Stage and Commit Your Changes
Add your new or modified file and commit it with a clear message:

```bash
git add path/to/your-file
git commit -m "Add: brief description of your file"
```

*(To stage all changed files at once, you can use `git add .`)*

## 6. Push Your Branch to GitHub
Upload your branch to your forked repository:

```bash
git push -u origin HEAD
```

## 7. Open a Pull Request (PR)
Submit your changes for review by opening a Pull Request:

```bash
gh pr create --web
```

Your browser will open—add a title and short description of what you added, then click **Create pull request**.

## Guidelines
- Keep your changes focused on a single feature or fix.
- Write clear, descriptive commit messages.
- Do not commit sensitive files (passwords, API keys, or `.env` files).
