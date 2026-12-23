import { expect, type Locator, type Page } from '@playwright/test';

interface Confirm {
  (): Locator;
  do: {
    accept(): Promise<void>;
    cancel(): Promise<void>;
  };
  locators: {
    buttons: {
      accept: Locator;
      cancel: Locator;
    };
    message: Locator;
  };
}

/** The table whose row a deferred delete removes last, after the objects. */
type DeletedTable = 'items' | 'images' | 'categories';

interface Toast {
  (): Locator;
  do: {
    close(): Promise<void>;
    /** Closes an error toast, which offers no action. */
    dismissAlert(): Promise<void>;
    commitDeletion(table: DeletedTable): Promise<void>;
    hold(): Promise<void>;
    undo(): Promise<void>;
    undoByKeyboard(): Promise<void>;
  };
  locators: {
    alert: Locator;
    buttons: {
      action: Locator;
      close: Locator;
    };
  };
}

interface ImageViewer {
  (): Locator;
  do: {
    close(): Promise<void>;
    /** Opens the edits under Edit, unless they are open already. */
    openEdits(): Promise<void>;
    /** Clicks Edit, opening or leaving the photo's edit session. */
    toggleEdits(): Promise<void>;
    /** Saves the session's edits as one new photo, and waits until it has taken the original's place. */
    saveSession(): Promise<void>;
    undoEdit(): Promise<void>;
    cancelSession(): Promise<void>;
    applyRotation(): Promise<void>;
    applyEdit(): Promise<void>;
    applyCropByHand(): Promise<void>;
    applyAdjustment(): Promise<void>;
    deleteImage(): Promise<void>;
    previous(): Promise<void>;
    /** Opens the edit panel and cuts out the photo shown; the cut-out shows in its place once ready. */
    removeBackground(): Promise<void>;
    /** Opens the rotation's tools for the photo shown. */
    rotate(): Promise<void>;
    rotateLeft(): Promise<void>;
    rotateRight(): Promise<void>;
    /** Moves the slider from where it is by `steps` of 0.1°, by keyboard, as a collector without a pointer would. */
    nudgeAngle(steps: number): Promise<void>;
    straighten(): Promise<void>;
    resetRotation(): Promise<void>;
    cancelRotation(): Promise<void>;
    /** Applies the rotation, saves the session, and waits until the turned photo has taken the original's place. */
    saveRotation(): Promise<void>;
    makeCover(): Promise<void>;
    next(): Promise<void>;
    /** Opens the edit panel and crops the photo shown to its item; the crop shows once the item is found. */
    cropToItem(): Promise<void>;
    cancelEdit(): Promise<void>;
    /** Applies a crop or cut-out, saves the session, and waits until it has taken the original's place. */
    saveEdit(): Promise<void>;
    /** Opens a frame over the photo shown, to crop it by hand. */
    cropByHand(): Promise<void>;
    /** Drags a corner of that frame by `by` screen pixels, as a finger or mouse would. */
    dragCropCorner(
      corner: CropCorner,
      by: { x: number; y: number },
    ): Promise<void>;
    /** Moves the frame by keyboard from where it is, `presses` times in the arrow's direction. */
    nudgeCropFrame(
      key: 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown',
      presses: number,
    ): Promise<void>;
    toggleCropLock(): Promise<void>;
    cancelCropByHand(): Promise<void>;
    /** Applies the hand-drawn crop, saves the session, and waits until it has taken the original's place. */
    saveCropByHand(): Promise<void>;
    /** Opens the adjustment's sliders for the photo shown. */
    adjust(): Promise<void>;
    setAdjustment(
      slider: 'brightness' | 'contrast' | 'saturation',
      percent: number,
    ): Promise<void>;
    resetAdjustment(): Promise<void>;
    cancelAdjustment(): Promise<void>;
    /** Applies the adjustment, saves the session, and waits until the adjusted photo has taken the original's place. */
    saveAdjustment(): Promise<void>;
  };
  locators: {
    buttons: {
      close: Locator;
      deleteImage: Locator;
      edit: Locator;
      previous: Locator;
      removeBackground: Locator;
      rotate: Locator;
      crop: Locator;
      cropByHand: Locator;
      makeCover: Locator;
      adjust: Locator;
    };
    editTools: Locator;
    photo: Locator;
    position: Locator;
    rotation: {
      controls: Locator;
      left: Locator;
      right: Locator;
      angle: Locator;
      angleValue: Locator;
      straighten: Locator;
      reset: Locator;
      cancel: Locator;
      apply: Locator;
      preview: Locator;
    };
    edit: {
      controls: Locator;
      status: Locator;
      preview: Locator;
      cancel: Locator;
      apply: Locator;
    };
    adjust: {
      controls: Locator;
      preview: Locator;
      brightness: Locator;
      contrast: Locator;
      saturation: Locator;
      reset: Locator;
      cancel: Locator;
      apply: Locator;
    };
    session: {
      controls: Locator;
      undo: Locator;
      cancel: Locator;
      save: Locator;
    };
    manualCrop: {
      view: Locator;
      frame: Locator;
      controls: Locator;
      lock: Locator;
      cancel: Locator;
      apply: Locator;
      /** A crop-by-hand offered where Crop to the item found nothing. */
      instead: Locator;
    };
  };
}

type CropCorner = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';

export function initConfirm(page: Page): Confirm {
  const root = page.getByTestId('dialog-message');
  const locators = {
    buttons: {
      accept: page.getByTestId('confirm-accept'),
      cancel: page.getByTestId('confirm-cancel'),
    },
    message: root,
  };
  const interactions = {
    accept: async () => {
      await locators.buttons.accept.click();
    },
    cancel: async () => {
      await locators.buttons.cancel.click();
    },
  };
  return Object.assign(() => root, { locators, do: interactions });
}

export function initToast(page: Page): Toast {
  const root = page.getByTestId('toast');
  // The newest toast that offers an action: a plain success toast may still be on screen beside the undo one.
  const pending = root.filter({ has: page.getByTestId('toast-action') }).last();
  const locators = {
    // An error toast, the one kind that interrupts; a success toast may be on screen beside it.
    alert: root.and(page.getByRole('alert')),
    buttons: {
      action: pending.getByTestId('toast-action'),
      close: pending.getByTestId('toast-close'),
    },
  };
  const interactions = {
    close: async () => {
      await locators.buttons.close.click();
    },
    dismissAlert: async () => {
      await locators.alert.getByTestId('toast-close').click();
    },
    // Closing ends the undo window; waiting for the row's delete keeps a navigation from aborting it.
    commitDeletion: async (table: DeletedTable) => {
      const deleted = page.waitForResponse(
        (response) =>
          response.request().method() === 'DELETE' &&
          new URL(response.url()).pathname.endsWith(`/rest/v1/${table}`),
      );
      await locators.buttons.close.click();
      expect((await deleted).ok()).toBe(true);
    },
    // A pointer resting on the toast stops its timer until it leaves.
    hold: async () => {
      await pending.hover();
    },
    undo: async () => {
      await locators.buttons.action.click();
    },
    // From wherever focus is: the toasts come last in the tab order.
    undoByKeyboard: async () => {
      await page.keyboard.press('ControlOrMeta+z');
    },
  };
  return Object.assign(() => root, { locators, do: interactions });
}

export function initImageViewer(page: Page): ImageViewer {
  const root = page.getByTestId('image-viewer');
  // The src of the photo an edit started on, which a saved edit replaces.
  let edited = '';
  const locators = {
    buttons: {
      close: root.getByTestId('close-image'),
      deleteImage: root.getByTestId('delete-image'),
      edit: root.getByTestId('edit-photo'),
      previous: root.getByTestId('previous-image'),
      removeBackground: root.getByTestId('remove-background-image'),
      rotate: root.getByTestId('rotate-image'),
      crop: root.getByTestId('crop-image'),
      cropByHand: root.getByTestId('crop-by-hand'),
      makeCover: root.getByTestId('make-cover'),
      adjust: root.getByTestId('adjust-image'),
    },
    editTools: root.getByTestId('edit-tools'),
    photo: root.getByTestId('viewer-photo'),
    position: root.getByTestId('image-position'),
    rotation: {
      controls: root.getByTestId('rotation-controls'),
      left: root.getByTestId('rotate-left'),
      right: root.getByTestId('rotate-right'),
      angle: root.getByTestId('rotation-angle'),
      angleValue: root.getByTestId('rotation-angle-value'),
      straighten: root.getByTestId('straighten-image'),
      reset: root.getByTestId('rotation-reset'),
      cancel: root.getByTestId('rotation-cancel'),
      apply: root.getByTestId('rotation-apply'),
      preview: root.getByTestId('rotation-preview'),
    },
    edit: {
      controls: root.getByTestId('edit-controls'),
      status: root.getByTestId('edit-status'),
      preview: root.getByTestId('edit-preview'),
      cancel: root.getByTestId('edit-cancel'),
      apply: root.getByTestId('edit-apply'),
    },
    adjust: {
      controls: root.getByTestId('adjust-controls'),
      preview: root.getByTestId('adjust-preview'),
      brightness: root.getByTestId('adjust-brightness'),
      contrast: root.getByTestId('adjust-contrast'),
      saturation: root.getByTestId('adjust-saturation'),
      reset: root.getByTestId('adjust-reset'),
      cancel: root.getByTestId('adjust-cancel'),
      apply: root.getByTestId('adjust-apply'),
    },
    session: {
      controls: root.getByTestId('edit-session'),
      undo: root.getByTestId('session-undo'),
      cancel: root.getByTestId('session-cancel'),
      save: root.getByTestId('session-save'),
    },
    manualCrop: {
      view: root.getByTestId('manual-crop'),
      frame: root.getByTestId('crop-frame'),
      controls: root.getByTestId('manual-crop-controls'),
      lock: root.getByTestId('manual-crop-lock'),
      cancel: root.getByTestId('manual-crop-cancel'),
      apply: root.getByTestId('manual-crop-apply'),
      instead: root.getByTestId('edit-crop-by-hand'),
    },
  };
  // Every edit waits behind Edit, in a session on the photo read once; clicking Edit with its list out would leave it.
  const openEdits = async () => {
    if (
      (await locators.buttons.edit.getAttribute('aria-expanded')) !== 'true'
    ) {
      // After an edit, Edit only brings its list back: the session, and the photo it started on, go on.
      if ((await locators.session.controls.count()) === 0)
        edited = (await locators.photo.getAttribute('src')) ?? '';
      await locators.buttons.edit.click();
    }
    await expect(locators.editTools).toBeVisible();
    await expect(locators.buttons.rotate).toBeEnabled();
  };
  // One upload for the whole session: the stored photo's signed URL gives way to its successor's.
  const saveSession = async () => {
    await expect(locators.session.save).toBeEnabled();
    await locators.session.save.click();
    await expect(locators.session.controls).toHaveCount(0);
    await expect(locators.photo).not.toHaveAttribute('src', edited, {
      timeout: 45_000,
    });
    await expect(locators.photo).not.toHaveAttribute('src', /^blob:/);
  };
  const applyRotation = async () => {
    await expect(locators.rotation.apply).toBeEnabled();
    await locators.rotation.apply.click();
    await expect(locators.rotation.controls).toHaveCount(0);
  };
  const applyEdit = async () => {
    await locators.edit.apply.click();
    await expect(locators.edit.controls).toHaveCount(0);
  };
  const applyCropByHand = async () => {
    await expect(locators.manualCrop.apply).toBeEnabled();
    await locators.manualCrop.apply.click();
    await expect(locators.manualCrop.controls).toHaveCount(0);
  };
  const applyAdjustment = async () => {
    await expect(locators.adjust.apply).toBeEnabled();
    await locators.adjust.apply.click();
    await expect(locators.adjust.controls).toHaveCount(0);
  };
  const interactions = {
    close: async () => {
      await locators.buttons.close.click();
    },
    openEdits,
    toggleEdits: async () => {
      await locators.buttons.edit.click();
    },
    saveSession,
    undoEdit: async () => {
      await locators.session.undo.click();
    },
    // Opens the confirmation only where there are edits to lose: answering it is the caller's step.
    cancelSession: async () => {
      await locators.session.cancel.click();
    },
    applyRotation,
    applyEdit,
    applyCropByHand,
    applyAdjustment,
    // Opens the confirmation only: answering it is the caller's step.
    deleteImage: async () => {
      await locators.buttons.deleteImage.click();
    },
    previous: async () => {
      await locators.buttons.previous.click();
    },
    // The preview takes the photo's place, so its src is read before the edit starts.
    removeBackground: async () => {
      await openEdits();
      await locators.buttons.removeBackground.click();
      await expect(locators.edit.controls).toBeVisible();
    },
    makeCover: async () => {
      await locators.buttons.makeCover.click();
    },
    next: async () => {
      await root.getByTestId('next-image').click();
    },
    rotate: async () => {
      await openEdits();
      await locators.buttons.rotate.click();
      await expect(locators.rotation.controls).toBeVisible();
    },
    rotateLeft: async () => {
      await locators.rotation.left.click();
    },
    rotateRight: async () => {
      await locators.rotation.right.click();
    },
    nudgeAngle: async (steps: number) => {
      await locators.rotation.angle.focus();
      const key = steps < 0 ? 'ArrowLeft' : 'ArrowRight';
      for (let step = 0; step < Math.abs(steps); step += 1) {
        await page.keyboard.press(key);
      }
    },
    straighten: async () => {
      await locators.rotation.straighten.click();
    },
    resetRotation: async () => {
      await locators.rotation.reset.click();
    },
    cancelRotation: async () => {
      await locators.rotation.cancel.click();
    },
    // The new row's photo has a new path, so its signed URL differs from the original's.
    saveRotation: async () => {
      await applyRotation();
      await saveSession();
    },
    cropToItem: async () => {
      await openEdits();
      await locators.buttons.crop.click();
      await expect(locators.edit.controls).toBeVisible();
    },
    adjust: async () => {
      await openEdits();
      await locators.buttons.adjust.click();
      await expect(locators.adjust.controls).toBeVisible();
    },
    setAdjustment: async (
      slider: 'brightness' | 'contrast' | 'saturation',
      percent: number,
    ) => {
      await locators.adjust[slider].fill(String(percent));
    },
    resetAdjustment: async () => {
      await locators.adjust.reset.click();
    },
    cancelAdjustment: async () => {
      await locators.adjust.cancel.click();
      await expect(locators.adjust.controls).toHaveCount(0);
    },
    saveAdjustment: async () => {
      await applyAdjustment();
      await saveSession();
    },
    cancelEdit: async () => {
      await locators.edit.cancel.click();
    },
    saveEdit: async () => {
      await applyEdit();
      await saveSession();
    },
    // The frame is drawn over the photo once it has loaded, so the button waits for that.
    cropByHand: async () => {
      await openEdits();
      await expect(locators.buttons.cropByHand).toBeEnabled();
      await locators.buttons.cropByHand.click();
      await expect(locators.manualCrop.view).toBeVisible();
    },
    dragCropCorner: async (
      corner: CropCorner,
      by: { x: number; y: number },
    ) => {
      const handle = root.getByTestId(`crop-handle-${corner}`);
      const box = (await handle.boundingBox())!;
      const start = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      await page.mouse.move(start.x, start.y);
      await page.mouse.down();
      await page.mouse.move(start.x + by.x, start.y + by.y, { steps: 5 });
      await page.mouse.up();
    },
    nudgeCropFrame: async (
      key: 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown',
      presses: number,
    ) => {
      await locators.manualCrop.frame.focus();
      for (let press = 0; press < presses; press += 1) {
        await page.keyboard.press(key);
      }
    },
    toggleCropLock: async () => {
      await locators.manualCrop.lock.click();
    },
    cancelCropByHand: async () => {
      await locators.manualCrop.cancel.click();
      await expect(locators.manualCrop.controls).toHaveCount(0);
    },
    saveCropByHand: async () => {
      await applyCropByHand();
      await saveSession();
    },
  };
  return Object.assign(() => root, { locators, do: interactions });
}
