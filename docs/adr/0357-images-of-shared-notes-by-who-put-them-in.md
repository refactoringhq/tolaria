---
type: ADR
id: "0357"
title: "A shared note opens the images that people with the whole vault put into it, which the vault's server reads from the history"
status: active
date: 2026-12-28
---

## Context

Single notes are shared with guests and by public links (ADR 0327), and access is given for a note,
not for other files (ADR 0296). An image in a note is a file of its own below `attachments/`. So
everyone who was given only the note saw a broken picture for each of them.

"Whoever may open a note may open every image in it" is not a safe rule. A guest who may edit the
note can write the address of any image of the vault into it. "Every image that was in it when
somebody with the whole vault last saved it" isn't safe, either: the guest writes the address, and
waits until the owner corrects a typo.

The rule of ADR 0356 holds here, too: **when in doubt, closed rather than open.** An image that
stays closed is acceptable. One that opens to somebody although nobody with the vault put it into
their note is not.

## Decision

**An image belongs to a shared note when the version that brought its address into the note was
written by somebody with the whole vault and showed the image, and every version that people with
the whole vault wrote since then still has the address. Whoever may open the note may open these
images. For each request the vault's server finds out from the history whether that is so. What a
guest writes never opens an image.**

- **The route stays** (protocol 1.15, capability `access.images`). `GET /v1/files/attachments/<image>`
  looks at the notes of an access ticket when the ticket doesn't cover the file itself. The request
  doesn't name a note, so a client has nothing to know or to get wrong. Every image that isn't open
  gets the answer of one that doesn't exist. Only files below `attachments/` that are images by their
  extension are asked about at all, and only for reading.
- **The history says who wrote what.** Commits of the desktop app, of GitHub and of the command line
  come from people who have the repository. Commits of this server name in a trailer whether people of
  the vault wrote them, guests, or both in one save (`Tolaria-Access`). A save of both also lists the
  images that people of the vault put in (`Tolaria-Image`). A commit from before this version that
  names somebody else than the owner doesn't say which of both they were, so it brings no image in.
- **To open is strict, to stay is loose.** An image comes in only when the note shows it, read by the
  codec that live editing writes notes with. Whether an address is in a text at all is asked in every
  way it can be written. So an address that a guest wrote in some odd form is a guest's address
  already before it becomes a picture. Some forms can only be read once the note is saved anew, such as
  the placeholder of a formula. So before an image comes into a note where guests wrote, the versions
  from before are read once more as a save would write them.
- **An address that a guest wrote first is closed in this note for good**, also when the owner saves
  the note with it a hundred times. The owner puts the image in again, which gives it an address of
  its own.
- **When people of the vault take an image out, it is out.** A guest can't bring it back. When a guest
  takes one out, the guest can put it back.
- **Renames take the images along,** and a deleted note that is restored has those of the restored
  version. A commit from elsewhere can also have moved text from one note to another or renamed an
  image. There an address counts as a guest's when a guest had written it in any note it may have come
  from. And when such a commit takes a closed image out of a note where guests wrote and brings another
  one in, that one is closed, too: it may be the same file under a new name.
- **The file has to be the same one.** When it was deleted and another file came to its path, nobody
  put that one into the note. A picture that was only changed stays open.
- **While a note is open for editing** the live document knows from which connection each change came.
  An image that somebody with the vault puts in opens at once, before it is saved. Every client says
  which of the document's authors it is, and what comes along with foreign changes brings nothing in.
- **Nothing is stored for this.** What was read of the history is remembered in memory, so an image
  costs the look at the commits since the last question. One question reads the history of at most 100
  notes; what is further away stays closed until the next questions got there.

In the app:

- **SVGs are shown by a `data:` address,** all other images by an object URL as before (ADR 0283). The
  server sends the images of shared notes with a policy under which no script runs, whatever way
  somebody opens the address.
- **An image that can't be shown has a calm panel** with its description instead of the browser's
  broken picture. That is also so on the desktop.
- **Only people with the whole vault add files.** A guest who pastes, drops or chooses one reads that,
  and nothing is uploaded.

## Alternatives considered

- **Refuse addresses of images in what guests write.** They could then move no image inside the note
  and paste no paragraph with one, and what is in the note from before would still have to be judged.
- **The images at the moment of sharing.** Simple, but an image the owner adds later would be missing,
  and nobody would understand why.
- **A record next to the vault, or in the repository.** It has to follow renames, restores and commits
  made elsewhere, that is, do the same work, and can be wrong on top of it. A hosted server starts with
  an empty disk.
- **`git log -S`, or blame.** Both find texts and lines. Neither says who first wrote an address in
  another form, or what a rename or a merge did to it.
- **A guest's edits saved apart from those of the owner.** People who write together would see their
  notes saved in turns, and the order of their edits is not that of the saves.
- **A route for images that names the note.** The server has to look at the same history, and the
  client would have to know which note a picture belongs to.
- **The history of every attachment, to know a picture again under a new name.** It means comparing the
  contents of all pictures of a vault. The simple rule above closes more, and reads only the note.

## Consequences

- An image that a member put in on the web before this version, or anybody in a save together with a
  guest, stays closed until it is put in again. The owner's own images from before open at once.
- An image can stay closed although it could be open, for example in the copy that keeps a conflict,
  when its file was committed later than the note, or after a crash in the seconds before a save.
- Somebody who works outside the web app and in one commit takes a guest's address out and puts a new
  image in has to put it in again, as a file with another name. In notes of more than 500,000
  characters where guests wrote, and in those with more than 100,000 characters around the names of
  images, every image that comes later stays closed.
- A copy of a note is a new note, and whoever made the copy put in what it contains. When it is shared
  with a guest, it opens the images whose addresses that guest had written in the first one.
- Images outside `attachments/` are not shown to guests. Images inside a line of text, a quote or a
  table aren't shown on the web to anybody, as before.
- The page needs a policy that allows `blob:` and `data:` images. The hosted front sends it with the
  page, and the service worker keeps the page with its headers until the next build of the app. So a
  front changes its policy before it offers the build that needs it.
- An image that is refused is asked for again the next time the note is opened, not before.
- Commit messages of this server have up to two kinds of lines more. Somebody with push access can
  write such lines, too. They can read every image of the vault anyway.

### What triggers re-evaluation

- Guests are allowed to add images.
- Folders are shared.
- Notes show other files than images to guests, such as PDFs.
