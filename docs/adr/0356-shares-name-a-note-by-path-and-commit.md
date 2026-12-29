---
type: ADR
id: "0356"
title: "A share names its note by a path in one commit, and the vault's server finds the note again in the history"
status: active
date: 2026-12-28
amends: "0353"
---

## Context

Single notes are shared with guests and by public links (ADR 0327). The hosted front keeps the
shares and puts them into access tickets, and the vault's server enforces them (ADR 0296). Both
named a note by its path.

A path isn't the note. After a rename or a move the people it was shared with lost it, and its
public link was dead. Worse, a new note under the old name was open to all of them, and so was
whatever came to the path of a deleted note.

A markdown file has no identity of its own. Renames happen in the app, in the desktop app, on
GitHub and on the command line, and only some of them pass the server. What all of them leave
behind is the git history.

One rule decides every open case: **when in doubt, closed rather than open.** That a share gets
lost in a rare case is acceptable. That a note opens to somebody it wasn't shared with is not.

## Decision

**A share says "the note that was at this path in this commit". Whoever holds such a grant gets
that note where it is now, and nothing while it is deleted. The server follows the note through the
commits since then, by what they say or by the text, and treats a note it can't tell for certain as
gone.**

- **Tickets carry the commit** (protocol 1.14, `at`). The server looks where the note is at the
  moment of each request, under the lock of a write. So the old path is refused from the very
  commit of the rename, whether or not the front has heard of it. Open live documents and the
  change feed follow in the same way.
- **The front asks, the server doesn't report.** `POST /v1/access/places` says for each share
  where its note is, or since when it is gone. The answer replaces the question and is as true
  tomorrow as today. So it can be asked late, twice or in any order, and nothing has to be stored,
  queued or delivered. A header on answers (`Tolaria-Access-Moved`) says when asking is worth it.
- **What this server did itself is certain.** Each of its commits does one thing and names it in
  its first line. A rename there moves the note, also with its folder. Everything else that takes
  the file away makes the note gone.
- **Other commits are judged by the text.** A file they left alone is the note. For the rest only
  the note's own text counts: the sentences and list items that no other note had, because notes
  made from one template look alike.
  - **Edited in place, it is still the note.** People change a lot in one commit, so this is
    generous. Enough is the same title with practically the same text, or more than half of the own
    text, compared by three words in a row, or the same title with whole sentences of its own (40
    bytes, for a list that was cut down 12). A note with hardly any text of its own, such as an empty
    one or one fresh from its template, may be filled in.
  - **Unless another note of the commit could be the one.** When a note that the commit wrote has half
    of the own text, or as much of it as is left here, nobody can tell which of them was shared. For a
    note with hardly any text it is enough that a new one has the same, or that what was added comes
    from a note the commit deleted or changed. Then the note is gone.
  - **Not at its path any more, it is where exactly one file has practically its text:** at least 90 %
    of the words and half of its own text, 40 bytes or more. Text that is identical has to have 12
    bytes of its own. With several such files, or none, the note is gone. The same counts when another
    note of the vault took the path as it was.
- **A merge has to agree.** A side that left the file alone decides. Otherwise all sides have to
  come to the same path.
- **A deleted note comes back** through a restore of this server, which names the version it
  took, or when a commit puts the identical file to the same path, also when another note is there by
  then. A new note that only has the name is another note. And a restore of a version from another
  note, which had the path before, makes the one that is there now gone.
- **"Undo" restores the deleted version when it can.** Deleting answers with the checkpoint that
  had the note, and "Undo" asks for that version, so its shares are back with it. ADR 0353 wrote
  the text back as a new note. That still happens without a connection, with an older server and
  when something else has taken the note's place. The words typed last are in that version, because
  the app waits for them before it deletes.
- **A replay joins both histories.** Local commits that meet new ones of the remote were squashed
  into one commit before (ADR 0310 says which version keeps its path, and still does). That commit
  now has two parents, the remote's and the local one, so what happened to a note in the local ones
  can be followed. Only when the remote's history was rewritten is it a single commit as before,
  because joining would bring back what was removed there.

Grants without a commit mean the path as it stands, as they always did. Old fronts, and shares of
other files and of the whole vault, are not affected.

## Alternatives considered

- **An id in the note's frontmatter.** It would survive everything, but it changes people's
  files, and copying a note copies the id: two notes would then claim one share.
- **The server reports renames to the front.** It has to know the front, keep a queue that
  survives a restart, deliver in order and exactly once, and is wrong for as long as a report is
  under way. The history already is that queue.
- **Git's own rename detection.** It pairs files that are 50 % alike, and for notes made from one
  template that is any two of them. It also says nothing about what was deleted and restored.
- **The document ids of live editing.** They follow renames already, but they are kept on the
  server's disk, and a hosted server starts with an empty one.
- **Following notes by the exact content only.** Simple and safe, but renaming a note in the app or
  on the desktop also changes its title, and often its links, in the same commit.

## Consequences

- A share is lost when the history doesn't say for certain that it is still the note. The owner shares
  it again. In the web app only a restore can do that (above). Outside of it, one commit does when it
  - replaces a note's text, rewords one of a few words, or exchanges every entry of a short list;
  - renames a note and changes more than about a tenth of it, or renames one with hardly any text;
  - moves as much of its text to another note as stays, or puts a copy in its place, even one with
    practically the same text;
  - fills a note with hardly any text while it creates others like it, or with words of a deleted one.

  The same holds for commits a rewritten history no longer has.
- Following costs a look at every commit since the one in the grant. The server remembers where a
  note was last. The front replaces commits that are more than 200 behind when it asks.
- Someone with push access to the repository can make a commit that looks like one of this server's.
  They can read and change every note of the vault anyway.
- The history shows more merge commits than before. The desktop app makes the same kind when it pulls.
- Who holds single notes gets neither the history of another note that had the path before, nor the
  names of notes that take it later. The message of a commit made elsewhere can name any note, so they
  read `Update <path>` for every version.

### What triggers re-evaluation

- Notes get an identity of their own for another reason.
- Folders are shared: a folder has no text to know it by.
