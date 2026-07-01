# YouTube Independent Scroll

A lightweight Chrome Extension that drastically improves the YouTube viewing experience by separating the video/comments section from the recommended videos sidebar. 

Read comments, browse recommendations, and watch the video — all at the same time without losing your place.

## Features

- **Draggable Split Layout:** Dynamically adjust the width of the video and recommendation panes using a smooth, draggable divider. The video intelligently resizes to fit its new bounds without cropping.
- **Three Viewing Modes:**
  - **Off Mode:** Standard YouTube layout.
  - **Split Mode:** Isolates the left column (Video + Comments) from the right column (Recommendations) so they can be scrolled completely independently.
  - **Swap Mode:** Moves the Comments section to the right sidebar, and pushes the Recommendations below the video. Perfect for reading comments while watching!
- **Floating Quick Toggle:** A sleek, non-intrusive floating button allows you to quickly cycle through the three modes. 
- **Keyboard Shortcut:** Cycle through modes instantly using `Ctrl+Shift+Y`.
- **Smart Fullscreen Detection:** Automatically hides the toggle button and disables layout overrides when you enter YouTube's native full-screen mode, restoring them exactly as they were when you exit.

## Installation

### From Source (Developer Mode)
1. Download or clone this repository.
2. Open Google Chrome and navigate to `chrome://extensions/`.
3. Enable **Developer mode** using the toggle in the top right corner.
4. Click the **Load unpacked** button in the top left.
5. Select the `youtube-independent-scroll` folder.

## How to Use

1. Navigate to any YouTube video (e.g., `https://www.youtube.com/watch?v=...`).
2. You will see a new floating toggle button in the bottom right corner of the screen.
3. **Click the button** or press **`Ctrl+Shift+Y`** to cycle between modes:
   - **Grey (Off):** Default YouTube.
   - **Red (Split):** Independent scroll activated.
   - **Purple (Swap):** Comments moved to the right sidebar.
4. **Drag the vertical divider** between the columns to resize the video player. **Double-click** the divider to instantly snap it back to the default YouTube width.

## Version History

- **v1.2.0**: Added 3-state toggle (Off/Split/Swap), fixed layout jitter during drag, added dynamic video resizing, and implemented smart fullscreen detection.
- **v1.1.0**: Introduced the visual floating toggle button and adjustable width divider.
- **v1.0.0**: Initial release featuring basic independent scrolling columns.

## Permissions

- `activeTab`: Required to securely inject the layout scripts and CSS into the specific YouTube video tab you are currently viewing.
- `storage`: Required to save your preferred viewing mode (Off, Split, or Swap) so it persists across different videos and browser sessions.
