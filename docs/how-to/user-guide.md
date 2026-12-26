# User guide

Recipes for specific tasks. New to the app? Start with
[Getting started](../tutorials/getting-started.md).

## Sign in and out

An account starts with Google (`/login`). After that you can sign in with a
passkey instead: open the user menu and tap the fingerprint symbol beside
**Passkey**, **Save passkey** for screen readers (the ⓘ next to it explains
it); your device asks for your fingerprint, face or screen lock and saves the
passkey, the same entry your password manager then lists. Next time, tapping
the fingerprint symbol on the login page, **Sign in with passkey**, is all it
takes. Your fingerprint or face never leaves the device. The user menu lists every saved passkey; remove the
one for a phone you lost, and it can no longer sign in. Deleting your account
removes them all.

**Sign out** is in the user menu (click
your email in the header). If the sign-out request fails — you are offline,
say — the session is cleared locally anyway, so you are never stuck signed in
on a device without network. Signing out also makes the browser forget the
collection you last had open; your theme, language, photo background and how
entries with two photos are shown stay.
Whether you get suggestions from photos belongs to your account, so it is the
same wherever you sign in.

## Delete your account

**Delete account**, at the bottom of the user menu, deletes your account for
good after one confirmation: every collection you own with its entries and
photos, every share you made and every share made to you, and your sign-in.
There is no undo, so export the collections you want to keep first. Anyone who
shared a collection of yours loses it; signing in again with the same Google
account starts a new, empty account.

If someone let you edit their collection, the entries you created there go
with your account. Photos you added to _their_ entries are theirs and stay.

## See how much photo storage you use

The user menu shows it at the top: how many photos you have and how much of your
512 MiB they take, thumbnails included. Every photo on your own entries counts,
whoever added it and also where you created the entry in a category shared with
you; photos on other people's entries do not. At 512 MiB or 10,000 photos, new
ones are refused until you delete some.

## Help

**Help** in the user menu opens a short guide to each feature, in the
language the app is set to. **Ctrl+/** (**Cmd+/** on a Mac) opens it from
anywhere, even inside a text field. With no categories yet, the empty page has
a **How it works** button that opens the same guide.
If your categories or entries fail to load, the page says so and offers
**Try again** instead of showing them as empty.

**Privacy** (_Datenschutz_) opens the privacy notice (`/privacy`): what
CollectionBuddy stores, who receives it and for how long. **Legal notice**
(_Impressum_) leads to the page on nobuddy.org that says who runs the app. Both
open without signing in: the sign-in page, the user menu and the help link them.

## Categories

You always browse one category at a time.

- **Create**: type a name in the category picker, click **+**. Names must be
  non-blank and are unique per account, case-insensitively — `Coins` and
  `coins` collide.
- **Switch**: open the picker (the expand button next to the current name) and
  pick from the list.
- **Rename**: select the category, edit the name in the text field, confirm.
  Same rules as creation. Whitespace is trimmed and collapsed on save.
- **Delete**: select the category, click **Delete** beside its name, confirm.
  Its items are deleted with it: every item belongs to exactly one category.
- **Entries with two photos**: how the category's cards show two photos
  side by side. **Square** (the default) suits round items such as coins,
  **Portrait** upright ones such as portrait postcards, and **Show whole** never
  cuts anything off, for landscape postcards. Cards with one photo, or three and
  more, stay as they are. The choice applies to this category on this device
  only, so a phone and a desktop can differ. Anyone who can open the category can
  choose, and nobody changes it for anyone else. Until you choose, a category
  looks the way its owner once set it for everyone, otherwise **Square**.

The picker opens collapsed on the category you had selected last.

## Share a category

Sharing gives another CollectionBuddy account access to one category: its
items, tags, places, and photos. There is no public link — only an account
can be granted access, and it is read-only until you say otherwise.

- **Share**: select the category, enter the other person's email in the share
  field, optionally pick an expiry date, click the share icon. There is no
  accept step: the grant works the moment that email signs in, even for the
  first time.
- **Let someone edit**: tick **Can edit** beside their name (on a narrow screen,
  the pen icon opens the same choice) and confirm. They can then add, change
  and delete items and photos in that category — marked **Editor** in the
  list. They still cannot rename it, delete it, or share it; those stay with
  you, as does taking edit access away again. They can get
  [suggestions from a photo](#get-suggestions-from-a-photo) there only while you
  have **AI suggestions from photos** on as well; the category's name and up to
  100 of its tags then go to Cloudflare with the photo, a new one or one already
  stored there.
- **Expiry**: access ends at the end of the chosen day. Blank means no expiry.
- **Revoke**: trash icon beside the email in the shared-with list, confirm.
  Access ends at once. **Undo** in the confirmation shares it again with the
  same role and expiry.
- **Entries an editor added** stay theirs: you do not see them in your copy
  of the category, while everyone it is shared with does. Once you revoke the
  editor or take edit access away, they can no longer change or delete those
  entries or their photos. Deleting the category removes them; so can the
  editor, if you let them edit again.
- **Photos an editor adds to your entries** are yours: you see them, they
  count towards your storage, and once you revoke the editor they can no
  longer remove or replace them.
- **Leave a category shared with you**: the delete control on a shared category
  leaves it instead, at once and with no undo: only the owner can share it with
  you again. The owner's copy is untouched.

## Import and export a category

- **Export**: select a category, click **Export**. You get a `.zip` with every
  item's data and photos. Large categories take a while; the button shows
  progress and **Cancel** stops it. Only the owner can export: on a category
  shared with you, **Export** is disabled.
- **Import**: click **Import**, pick a `.zip` exported from CollectionBuddy. It
  becomes a new category. A taken name gets a suffix (`Coins (2)`) rather than
  overwriting or failing; a name at the 200-character limit is shortened to
  make room for it. Each item keeps its photos in their order, so its cover
  photo stays the same. An export you unzipped and zipped again with your
  system's own tool imports too, whether you zipped the export's folder or
  only the files inside it, as long as it is not encrypted and holds one
  export only. A damaged archive, or one that unpacks to more than an import
  accepts, is refused with a message saying which, and nothing of it is kept.
  An import that fails or is cancelled takes back what it created; if the
  connection is too bad even for that, the unfinished category stays in the
  list for you to delete.

## Items

- **Add**: **+** above the item grid.
- **Edit**: the pencil icon at the bottom of the card. On a phone this form and
  the one for a new item fill the screen.
- **Delete**: the trash icon at the bottom of the card, confirm. Photos are
  deleted first, then the item.

Deleting an item, a photo or a category can be taken back: **Undo** in the
confirmation that appears, or **Ctrl+Z** (**Cmd+Z** on a Mac) from anywhere
outside a text field. The delete is sent when that confirmation closes,
after a few seconds or with its close button; the seconds stop counting while
the pointer rests on it or keyboard focus is inside it. Signing out sends it
first; reloading or closing the tab before then asks, because leaving would
cancel the delete and keep the item.

A red message says that something did not work. It stays until you close it,
while other messages go away by themselves.

| Field | Notes |
| --- | --- |
| Title | Required. |
| Description | Optional. |
| Place | Optional. Suggestions appear from the third character, from the [Photon](https://photon.komoot.io/) geocoder. Pick a suggestion to pin the item exactly there. Free text is kept too: saving looks it up once on Photon and keeps the position it finds, so the map can pin it. If Photon does not know the place or does not answer, the item is saved all the same, without a position. |
| Tags | Optional. Enter or comma adds a chip, and saving adds a tag still being typed; Backspace on an empty tag field removes the last one. Duplicates are ignored. While you type, the collection's own tags that match are offered below or above the field, whichever has room, the most used first; pick one with a tap, or with the arrow keys and Enter. Case and accents do not matter, so `munze` finds _Münze_, and a tag that differs from an existing one only in case takes the existing spelling. To correct its case, remove the tag from the item and type it as it should be. |

On save, whitespace is trimmed, blank fields become empty, and tags are
deduplicated and sorted. The description keeps its line breaks; in the other
fields a line break becomes a space. An item shows two lines of its
description; **Show more** opens the rest.

### Get suggestions from a photo

With **AI suggestions from photos** ticked in the user menu, press
**AI suggestions**, above the title in the item's form. An AI model reads the
photo and offers a title, or up to three to choose from, a place, tags and the
text on the item, which goes into the description. An answer takes a few
seconds.

- **A new item** can take its photo right there: **Take photo** (on a phone or
  tablet) or **Choose photo**. It uploads with the item when you save.
  **Remove photo** lets you choose another.
- **An item you already have** offers the same once you edit it, if it has a
  photo. The form shows the photo that is read: the cover, or with several
  photos the one you choose, such as the back of a coin. This never changes or
  deletes a stored photo.
- **You pick.** Each suggestion is a button that fills its field when you press
  it. Under **Add**, marked with a plus sign, is what replaces nothing: tags,
  the text, and a title or a place the item does not have yet. **Use all** takes
  all of it at once. What you have taken is not offered again when you correct
  it. A tag marked **(new)** is one your collection does not have yet. Nothing
  is stored before you save, and you can change every field as usual. Where the
  item already has the suggested title or place, the form says so instead of
  offering it, and a text that only repeats the title is left out. Check
  years and names: the model can be wrong.
- **Replacing.** A title or a place the item already has, or you have typed, is
  replaced only when you press a suggestion under **Replace title** or **Replace
  place**. After **Now:** the box shows what the field has at the moment, and
  below that, each with an arrow, what it could have instead. Changed your mind?
  The earlier title or place stays in the same box, marked **(as before)**, until
  you close the form. While something would be replaced, **Use all** reads **Add
  only what is new** and leaves the title and the place alone.
- **Several titles.** Where an item could be named after more than one thing on
  it, such as the stork or the coat of arms on the same medal, the titles stand
  together in one box, **Title – choose one**, the best one first. Press the one
  you want; the others stay there in case you change your mind. **Use all** takes
  the first one, or leaves the one you chose. A title does not repeat the
  category's own name in front: in "Medaillen", "Medaille Rheinfall" is offered
  as "Rheinfall". Only where the rest would not be a name, as in "Medaille mit
  Adler", it stays whole. Two different places for an item without one share a
  box in the same way, **Place – choose one**.
- **What is sent, and when.** Only when you press **AI suggestions**, a reduced
  copy of the photo, stored or new, the collection's name and up to 100 of its
  tags go to Cloudflare, where an AI model reads the photo. CollectionBuddy
  keeps none of it, and Cloudflare, by its own statement, no longer than the
  answer needs, except where legal obligations require it. Think twice with
  letters and postcards that show other people's names. The [privacy
  notice](#help) has the details.
- **How many.** Suggestions for up to 150 photos a day for you, and for 600 for
  everyone together. Each press of **AI suggestions** that reaches the model
  counts as one photo, also when no answer comes. The user menu and the form
  show how many photos are left, for all accounts together once that is the
  smaller number. Once they are used up the form says so before you press
  anything, no photo is sent, and it tells you when it goes on: at midnight UTC,
  shown in your own time. The collection's tags are still offered while you
  type.

The setting is off until you tick it. It belongs to your account, so ticking or
unticking it once is enough for every device you sign in on. If the menu says
that the setting is not loaded, it counts as off until **Try again** works.

**In a shared category** you can send a photo only if you and the owner both have
the setting on. If the owner has not, the form says so and sends no photo; you
can still give the item its photo and fill in the rest yourself. The other way
round, while you have it on, people you let edit a category of yours can send
photos from there, together with the category's name and tags. Someone who may
only view a category has no form there, and so can send nothing.

**The owner's setting decides for every photo there**, whoever added it. So a
photo you add to a category someone shared with you can be sent when its owner
and whoever presses **AI suggestions** have the setting on, even while yours is
off. If you do not want that, keep the photo out of that category, delete it there
or ask its owner.

With **Look up by photo** ticked ([below](#do-i-already-have-this)), the button
also compares the photo with this collection and offers the tags and the place
that similar items share, the item itself left out. For that only a numeric
fingerprint of the photo is sent; the photo itself stays on your device. That
works with **AI suggestions from photos** off or used up too; the button then
says **Suggest**, as no AI is asked.

## Photos

- **Upload**: **+** at the bottom of the card (or the empty photo frame of an
  item that has none) → any image your browser can read. It is compressed to
  WebP (JPEG in Safari and on iOS) with a thumbnail before upload, so there is
  no size to worry about.
- **View full size**: click a thumbnail. Escape or the backdrop closes it.
- **Edit photo**: in the full-size view, the pencil opens the edits under it:
  **Remove background** and **Crop to the item** with background removal on
  ([below](#remove-the-background), [below](#crop-a-photo-to-its-item)),
  **Crop by hand** ([below](#crop-a-photo-by-hand)), **Rotate**
  ([below](#rotate-and-straighten-a-photo)) and **Adjust**
  ([below](#adjust-brightness-contrast-and-saturation)), one after another
  and saved once ([below](#edit-a-photo)).
- **Delete**: from the full-size view or the per-photo control, confirm.

An item can have any number of photos, in the order you added them. The
first is its cover, the one the card shows large. To choose another, open it
full size and choose the star, **Make cover**: it moves to the front, in the
card, the full-size view and an export. Deleting the cover makes the oldest
photo the cover again. Anyone who can edit the collection can choose the
cover; someone it is only shared with to view cannot.

### Edit a photo

Open a photo full size and choose the pencil, **Edit photo**. The photo is
read once, and the edits open under the pencil, with **Undo**, **Cancel** and
**Save** below the photo. Each edit shows its result in the photo's place; its
own **Apply** keeps it and the next edit starts from there, its **Cancel** or
Escape drops it. Once an edit or **Undo** changes the photo, the edits fold
away so the result is in full view; the pencil brings them back. **Undo**
takes back the last edit kept, up to ten of them.
Nothing is stored until **Save**: it stores every edit together as one new
photo in the original's place, so the cover and the order of the photos stay
as they were, and the photo loses quality to one compression however many
edits it took. A photo without its background stays see-through through every
later edit. If saving fails, your edits stay open, so you can choose **Save**
again.

While you edit, the photo stays on screen: paging, **Delete** and **Make
cover** wait. **Cancel**, Escape, the pencil again or closing the full-size
view leave the edits; with edits kept, they ask first whether to discard them.
Anyone who can edit the collection can edit its photos; someone it is only
shared with to view gets no pencil.

### Remove the background

Tick **Remove backgrounds** in the user menu. From then on a photo you add opens
a review first: the original, and next to it the item with its background
removed, on the photo background you chose (below) where the background is
now transparent: a checkerboard while it follows the theme. It works for any
item, a coin, a stamp, a figurine; several items in one photo are kept
together, with a little clear space around them so nothing touches the
edge of the frame, in the 4:3 frame the card shows the first photo in, so the
whole item shows on the card. **Use without background** uploads the result; **Keep original**
uploads the photo as it was, and is always available, also when no item was
found or the removal failed. Closing the review uploads nothing.

Everything happens in your browser. The first photo downloads a model of about
90 MB once, with its progress shown; **Download model now** in the menu does
that ahead of time, for example on Wi-Fi, and shows **Model downloaded** once
your browser has it. Removing a background takes about 20
seconds on a desktop computer, longer on a phone. With the box unticked,
uploads work exactly as before.

A photo already added can lose its background too: open it full size and
choose the pencil, **Edit photo**, then the scissors, **Remove background**.
As with a crop or a rotation, it happens right there in the full-size view:
the item without its background shows in the photo's place, and **Apply**
keeps it in the [edit](#edit-a-photo); **Cancel** or Escape drops it. A photo
that already has its background removed keeps its outline exactly and only
gains that clear space, in a moment and without the model, so an older cut-out
cropped close to the item can be given room this way. Anyone who can edit the
collection can do this; someone it is only shared with to view cannot.

### Crop a photo to its item

With **Remove backgrounds** ticked, a photo opened full size also offers
**Crop to the item** under **Edit photo**. It finds the item the way
background removal does, then crops the photo to it with a little room all
round, in the 4:3 frame the card shows the first photo in, so the whole crop
shows on the card. The background stays: only the table, floor or clutter
beyond the frame goes.

The crop shows in the photo's place first. **Apply** keeps it in the
[edit](#edit-a-photo); **Cancel** or Escape drops it. A photo already cropped
to its item, or one in which no item was found, says so and has nothing to
apply; where no item was found, **Crop by hand instead** lets you draw the
frame yourself. A photo without its background is cropped to its own outline,
without the model, and widened to 4:3 with transparency where it is too narrow. Anyone who can edit the collection can crop its photos;
someone it is only shared with to view cannot.

### Crop a photo by hand

Open a photo full size and choose the pencil, **Edit photo**, then **Crop by
hand**, the crop marks with handles. It needs no model, so it is there with or
without **Remove backgrounds**. A frame appears over the photo, and what lies
outside it is dimmed. Drag the frame to move it, or one of its corners to make
it larger or smaller; on a phone, the corners are big enough to take with a
finger. With the keyboard, Tab to the frame or a corner and move it with the
arrow keys, holding Shift for larger steps.

**Keep the card's 4:3**, ticked to begin with, holds the frame at the shape
the card shows the first photo in, so the whole crop shows on the card. Untick
it to crop to any shape. **Apply** keeps the crop in the
[edit](#edit-a-photo); **Cancel** or Escape drops it. A photo without its
background stays see-through where the frame takes in its transparency. As
with every other crop, anyone who can edit the collection can do this; someone
it is only shared with to view cannot.

### Rotate and straighten a photo

A photo taken from above, lying on a table, is often stored sideways: held
flat, the phone cannot tell which way is up. Open it full size and choose the
pencil, **Edit photo**, then **Rotate**:

- **Rotate left** and **Rotate right** turn it a quarter at a time.
- The **Angle** slider turns it by up to 45° either way, in tenths of a degree,
  with the arrow keys too; it catches at 0°, and **Reset** undoes every turn.
- **Straighten** appears for a photo without its background whose item is
  rectangular, a stamp, a card, a banknote, a book: it sets the slider to the
  smallest turn that squares the item. A round coin or an irregular figure
  gets no suggestion, and neither does an item already square.

What you see is a preview. **Apply** turns the photo in the
[edit](#edit-a-photo); **Cancel** or Escape drops the turn. A photo turned by
an angle is cropped to the largest upright rectangle inside it, as phone
galleries do; one without its background is kept whole instead, the new
corners see-through like the rest of its background. Anyone who can edit the
collection can rotate its photos; someone it is only shared with to view
cannot.

### Adjust brightness, contrast and saturation

Open a photo full size and choose the pencil, **Edit photo**, then **Adjust**.
Three sliders, **Brightness**, **Contrast** and **Saturation**, start at 100%
and change the photo on screen as you move them; Saturation at 0% makes it
black and white. **Reset** puts all three back. **Apply** keeps the adjustment
in the [edit](#edit-a-photo); **Cancel** or Escape drops it, and with every
slider at 100% there is nothing to apply. A photo without its background stays
see-through. Anyone who can edit the collection can adjust its photos; someone
it is only shared with to view cannot.

A photo that looks blurry is shown before it uploads, with **Keep anyway** and
**Skip this photo**. With **Remove backgrounds** ticked, the warning and **Skip
this photo** appear in the review instead.

## Search and pages

The search box above the grid matches title, description, place, and tags at
once, from the third character; one or two characters show the unfiltered
list. **×** clears it.

Press a tag on a card to show only the items with exactly that tag, with a chip
above the list naming it; its **×** shows every tag again, and so does
switching to another category. A search or a place from the map narrows the
list further.

Nine items per page, unless you choose 6, 12 or 24 under **Per page** below
the page numbers. The choice is shown once a collection has more than six
items, is remembered on this device, and keeps your place: the item that was
first on screen stays on the page you land on. Up to seven pages, every page
number is shown; beyond that the control shows first, last, and a window
around the current page.

## Do I already have this?

At a market or a fair, a photo answers whether an item is already in your
collection. Tick **Look up by photo** in the user menu; a camera button then
sits beside the search. It opens **Do I already have this?**: **Take photo**
(on a phone or tablet) or **Choose photo**, and the entries whose photos look
like it appear as cards, with photo, title, collection and place. The answer
is one of three: **Looks like one you have**, **Similar entries**, or **Nothing
like this in your collection**. It looks through every collection you can see,
the ones shared with you included. **Open** takes you to an entry, in its
collection, searched for its title; **Add as new entry** opens the new-entry
form in the open collection with the photo already attached, and uploads it
once you save.

It says "looks like", never "you have this": two coins of one type look the
same to it, and photos without their background are matched less surely than
photos of the item on a table, so they show more often under **Similar entries**.
In a collection of one kind of thing, coins say, everything looks alike to it.
**Looks like one you have** then needs one entry that stands out, so an item
entered three times or more reads **Similar entries**; and it can still name a
coin you do not have. The item may lie turned or be small in the photo: when the
first look finds no clear match, the app looks again closer up and with the
photo turned, which takes a few seconds longer on a phone.

The photo you look up stays in your browser; only a numeric fingerprint of it
is compared, and not stored. A photo you add on a device with the setting on
gets its fingerprint as it uploads. Photos added before, on another device,
by an import or by someone else are counted in the dialog ("214 photos are not
indexed yet"), and again under an answer that found no clear match; **Index
now** indexes them, with progress, goes on while you look something up, and can
be stopped and started again later. If indexing stops with an error, the dialog shows the
technical details under the message, to pass on when reporting it. Someone a collection is only shared with to view
cannot index it, so their lookups find its photos once its owner or an editor
has indexed them. The first lookup downloads a model of about 24 MB once;
**Download model now** in the menu does that ahead of time.

## Map

The map icon next to **+** opens a map of every item in the category that has
a place. An active search narrows the pins the same way it narrows the grid,
and a note at the bottom of the map names it; the map has no search field of
its own. It is not paged — it draws every match. A place saved without a
position, such as one Photon did not know or an item saved before positions
were looked up on saving, is looked up when someone who may edit the
collection opens the map, and its position is saved to the items there. A
note at the bottom counts the places the map could not pin; if you only view
a shared collection, those wait until its owner or an editor opens the map or
edits the item.

Press a pin to see the place and the items there. **Show in list** closes the
map and shows just those items, with a chip above the list naming the place;
its **×** shows every place again, and so does switching to another category.
The place narrows the list exactly, so items whose description merely
mentions it are not included, and a search typed meanwhile narrows the list
further.

If you allow location access, your position shows as a red marker; the map has
buttons to zoom to it and to frame all pins. If the places cannot be loaded,
**Try again** loads them once more.

## Language, theme and photo background

Three independent settings in the user menu, which fills the screen on a phone
and closes with its **×** button there:

- **Language** (_Sprache_): Deutsch / English. Detected from your browser on
  first visit, German if it is set to neither, then remembered. Dates and
  sizes are written the way the chosen language writes them.
- **Appearance** (_Darstellung_): System / Light / Dark. System follows your
  OS setting live. Light or Dark overrides it until you switch back; the
  phone's own bars above and below the installed app keep to the OS setting.
- **Photo background** (_Fotohintergrund_): Theme / Black / White, what shows
  through a photo's transparent parts, a cut-out's background say. Theme keeps
  the theme's own surface; Black or White is the same in both themes. Photos
  already saved follow the choice, and the saved files stay transparent.

## Accessibility

The app works with a keyboard and a screen reader: dialogs trap focus and close
on Escape, only the topmost one at a time (Escape on a confirmation raised in
the photo viewer leaves the viewer open, and its arrow keys wait for the
answer), confirmation dialogs focus **Cancel** rather than the destructive
action, and result counts for search and place suggestions are announced, as is
the page the pager has moved to, since nothing else says that they have
arrived. In the entry form, Tab closes
the place suggestions and Escape does so without closing the form. In the
collection strip, the arrow keys, Home and End move between collections without
opening them; Enter or Space opens the one in focus, and focus returns to the
button that reopens the strip. On the map, a screen reader names each pin after
its place, and Escape closes an open popup before it closes the map. After a
delete, Ctrl+Z (Cmd+Z) undoes it without tabbing to the confirmation at the
bottom of the page, and a screen reader reads the confirmation out together with
that shortcut. **Ctrl+/** (Cmd+/) opens the help from anywhere.
