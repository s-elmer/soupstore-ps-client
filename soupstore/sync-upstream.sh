#!/usr/bin/env bash
# Pull new upstream commits into `soupstore` through the `master` mirror.
#
#   master     untouched copy of the upstream repo (never commit to it)
#   soupstore  our branch (default); upstream changes arrive via `git merge master`
#
# Usage: ./sync-upstream.sh [--push] [--branch NAME]
#   --push         also push the updated `master` mirror to origin
#   --branch NAME  name of the sync branch (default: claude/upstream-sync-YYYY-MM)
#
# The script never touches `soupstore` itself: it makes a sync branch off
# origin/soupstore, merges master into it and verifies it. Open a PR from that
# branch. If the merge conflicts it stops, leaving the merge in progress.
# Same script lives in the server repo (deploy/) and the client repo (soupstore/).
set -euo pipefail

PUSH=0
BRANCH="claude/upstream-sync-$(date +%Y-%m)"
while [ $# -gt 0 ]; do
  case "$1" in
    --push) PUSH=1 ;;
    --branch) BRANCH="${2:?--branch needs a name}"; shift ;;
    *) echo "unknown argument: $1" >&2; exit 2 ;;
  esac
  shift
done

cd "$(git rev-parse --show-toplevel)"

if [ -n "$(git status --porcelain)" ]; then
  echo "Working tree is not clean; commit or stash first." >&2
  exit 1
fi

# Which repo are we in? Decides verification steps and the conflict hot-spot list.
if [ -d play.pokemonshowdown.com/src ]; then
  KIND=client
  VERIFY=(npm ci --no-audit --no-fund "&&" npm run build "&&" npm run typecheck "&&" npm test)
  HOTSPOTS="play.pokemonshowdown.com/src/{battle,battle-tooltips,battle-dex-data,battle-dex-search,battle-team-editor}.ts(x), src/oldclient/client-*.js, build-tools/build-indexes"
else
  KIND=server
  VERIFY=(node build "&&" npx mocha test/sim/soupstore/*.js "&&" npm test)
  HOTSPOTS="sim/dex.ts, sim/dex-formats.ts, sim/team-validator.ts, lib/database.ts, tools/build-utils.js, .gitignore, oxlint.config.mts"
fi

git remote get-url upstream >/dev/null
git fetch upstream
git fetch origin

# 1. Mirror: master must fast-forward to upstream/master. Anything else means
#    someone committed to master; stop rather than guess.
if ! git merge-base --is-ancestor refs/remotes/origin/master refs/remotes/upstream/master; then
  echo "origin/master has commits that are not in upstream/master; it must stay a pure mirror." >&2
  exit 1
fi
git update-ref refs/heads/master refs/remotes/upstream/master
NEW=$(git rev-list --count refs/remotes/origin/master..refs/heads/master)
echo "master mirror is $NEW commit(s) ahead of origin/master."
if [ "$PUSH" = 1 ]; then
  git push origin refs/heads/master:refs/heads/master
else
  echo "Not pushing the mirror. To publish it: git push origin master"
fi

# 2. Nothing new to merge?
if git merge-base --is-ancestor refs/heads/master refs/remotes/origin/soupstore; then
  echo "origin/soupstore already contains upstream master. Nothing to do."
  exit 0
fi

# 3. Merge into a sync branch cut from origin/soupstore.
git switch -c "$BRANCH" refs/remotes/origin/soupstore
if ! git merge --no-ff -m "Merge upstream $KIND master into soupstore" refs/heads/master; then
  echo
  echo "Merge conflicts. Resolve them, keep our customizations, then 'git commit'."
  echo "Usual hot spots ($KIND): $HOTSPOTS"
  echo "Then run: ${VERIFY[*]}"
  exit 1
fi

# 4. Verify.
echo "Verifying: ${VERIFY[*]}"
bash -c "${VERIFY[*]}"

echo
echo "Done. Review and push the branch, then open a PR into soupstore:"
echo "  git push -u origin $BRANCH"
