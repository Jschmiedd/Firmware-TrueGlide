#!/usr/bin/env bash
# TrueGlide : rapport avant une mise à jour sur une nouvelle version de Betaflight. Lecture seule.
# Usage : trueglide/outils/maj_betaflight.sh <nouvelle étiquette> <base actuelle> [<dépôt Betaflight>] > rapport.md
#   ex. : trueglide/outils/maj_betaflight.sh 2026.12.1 2026.6.2
#   logiciel : trueglide/outils/maj_betaflight.sh 2026.12.1 2026.6.2 https://github.com/betaflight/betaflight-configurator.git
# Tout se passe dans un dépôt temporaire (supprimé à la fin) qui lit les objets de ce dépôt : ni branche, ni étiquette,
# ni remote, ni configuration de ce dépôt ne sont modifiés. Aucun checkout, reset, merge ni push.
# La fusion d'essai se fait en mémoire (git merge-tree), avec la base actuelle de TrueGlide comme base de fusion.
set -euo pipefail
VERSION='^[0-9]+\.[0-9]+\.[0-9]+$'
TAG="${1:?nouvelle étiquette Betaflight, ex. 2026.12.1}"
OLD="${2:?base actuelle de TrueGlide, ex. 2026.6.2}"
URL="${3:-https://github.com/betaflight/betaflight.git}"
[[ "$TAG" =~ $VERSION && "$OLD" =~ $VERSION ]] || { echo "Étiquettes attendues au format 2026.12.1" >&2; exit 1; }

HEAD_SHA=$(git rev-parse HEAD)
OBJ=$(cd "$(git rev-parse --git-common-dir)" && pwd)/objects
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
git init -q --bare "$TMP/r"
echo "$OBJ" > "$TMP/r/objects/info/alternates"
# ne pas proposer les objets de ce dépôt au serveur (dépôt parfois partiel) : téléchargement indépendant
G() { git -c core.alternateRefsCommand=true -c fetch.negotiationAlgorithm=noop --git-dir="$TMP/r" "$@"; }
# étiquettes amont rangées à part (jamais dans refs/tags) ; l'historique de la nouvelle version s'arrête à l'ancienne
G fetch -q --no-tags --depth=1 "$URL" "refs/tags/$OLD:refs/bf/old"
G fetch -q --no-tags --shallow-exclude="refs/tags/$OLD" "$URL" "refs/tags/$TAG:refs/bf/new"
OLDC=$(G rev-parse "refs/bf/old^{commit}")
NEWC=$(G rev-parse "refs/bf/new^{commit}")

echo "# Rapport de mise à jour : TrueGlide $(git rev-parse --short HEAD) (base Betaflight $OLD) sur Betaflight $TAG"
echo
echo "Date : $(date -u +%Y-%m-%d). Base de la fusion : Betaflight $OLD \`${OLDC:0:9}\`. Betaflight $TAG : \`${NEWC:0:9}\`."
echo "Fusion d'essai en mémoire seulement : aucune branche changée."
echo

# merge-tree : 0 = sans conflit, 1 = conflits ; tout autre code est une vraie erreur (objet manquant…) : arrêt
RC=0
MT=$(G merge-tree --write-tree --name-only --no-messages --merge-base="$OLDC" "$HEAD_SHA" "$NEWC") || RC=$?
if [ "$RC" -ne 0 ] && [ "$RC" -ne 1 ]; then
    echo "Erreur de la fusion d'essai (code $RC) : rapport impossible" >&2
    exit 1
fi
CONF=$(printf '%s\n' "$MT" | tail -n +2)
echo "## 1. Fichiers en conflit ($(printf '%s' "$CONF" | grep -c . || true))"
echo
printf '%s\n' "$CONF" | sed '/^$/d; s/^/- `/; s/$/`/'
echo

# changements propres à TrueGlide : depuis sa base ; changements Betaflight : de cette base à la nouvelle version
OURS=$(G diff --name-only "$OLDC" "$HEAD_SHA")
THEIRS=$(G diff --name-only "$OLDC" "$NEWC")
BOTH=$(comm -12 <(printf '%s\n' "$OURS" | sort) <(printf '%s\n' "$THEIRS" | sort))
echo "## 2. Fichiers changés par TrueGlide ET par Betaflight $TAG ($(printf '%s' "$BOTH" | grep -c . || true))"
echo
echo "À relire un par un, même sans conflit : le changement Betaflight peut casser l'ajout TrueGlide."
echo
printf '%s\n' "$BOTH" | sed '/^$/d; s/^/- `/; s/$/`/'
echo

PG=src/main/pg/pg_ids.h
if G cat-file -e "$HEAD_SHA:$PG" 2>/dev/null && G cat-file -e "$NEWC:$PG" 2>/dev/null; then
    echo "## 3. Numéros de réglages (pg_ids.h)"
    echo
    # « valeur nom » pour chaque #define PG_xxx <nombre>
    pgs() { grep -oE '^#define[[:space:]]+PG_[A-Z0-9_]+[[:space:]]+[0-9]+' | awk '{print $3, $2}' | sort -u || true; }
    # valeurs déjà utilisées deux fois dans la nouvelle version de Betaflight (anciens noms gardés) : voulues
    if [ -z "$(G show "$HEAD_SHA:$PG" | pgs)" ] || [ -z "$(G show "$NEWC:$PG" | pgs)" ]; then
        echo "**Avertissement : lecture de pg_ids.h impossible, numéros non contrôlés.**"
        echo
    fi
    KNOWN=$(G show "$NEWC:$PG" | pgs | awk '{c[$1]++} END {for (v in c) if (c[v] > 1) print v}' | sort -n)
    DUP=$( { G show "$HEAD_SHA:$PG"; G show "$NEWC:$PG"; } | pgs | sort -u \
        | awk -v known=" $(printf '%s ' $KNOWN)" '{c[$1]++; n[$1]=n[$1]" "$2}
              END {for (v in c) if (c[v] > 1 && index(known, " " v " ") == 0) print v ":" n[v]}' | sort -n)
    if [ -n "$DUP" ]; then
        echo "**Numéro utilisé deux fois après la fusion (à corriger avant tout essai) :**"
        printf '%s\n' "$DUP" | sed 's/^/- /'
    else
        echo "Aucun numéro en double."
    fi
    echo
fi

echo "## 4. Changements Betaflight sur les fichiers de la partie 2"
echo
if [ -n "$BOTH" ]; then
    # shellcheck disable=SC2086
    G log --no-merges --format='- %h %s' "$NEWC" -- $BOTH | head -200 || true
fi
echo
echo "## 5. Suite"
echo
echo "Suivre trueglide/MISE_A_JOUR_BETAFLIGHT.md, partie 9 : branche maj-betaflight-$TAG, fusion, conflits notés dans le suivi privé, construction -Werror, tests, audit jusqu'à zéro erreur, firmware d'essai (jamais en vol), fiche au banc."
