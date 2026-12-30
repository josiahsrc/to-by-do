function sample() {
  const DAY = 86400000
  const uid = () => Math.random().toString(36).slice(2, 10)
  const make = (q, title, notes = '', done = false) => ({ id: uid(), q, title, notes, done })
  const today = Date.now()
  const past = (from, to, items) => ({ id: uid(), startedAt: today - from * DAY, archivedAt: today - to * DAY, items })
  const board = (id, name, items) => ({ id, name, current: { id: uid(), startedAt: today - 2 * DAY, items }, archive: [] })
  return {
    open: 'personal',
    boards: [
      {
        id: 'personal', name: 'Personal',
        current: {
          id: uid(), startedAt: today - 3 * DAY, items: [
            make(0, 'Send back the signed lease'),
            make(0, 'Renew passport', 'Photo has to be less than six months old.\nThe office on 4th takes walk-ins before 10.'),
            make(0, 'Fix the crash when a file name has an emoji in it'),
            make(0, 'Call the dentist about Thursday'),
            make(0, 'Pay the electric bill', '', true),
            make(1, 'Return the shoes'),
            make(1, 'Reply to the group chat about dinner'),
            make(1, 'Pick a photo for the team page'),
            make(2, 'Write up the pricing idea', 'Three tiers is too many. Try one price and a free month.'),
            make(2, 'Set up automatic backups'),
            make(2, 'Plan the spring trip'),
            make(2, 'Read the retirement account paperwork properly'),
            make(3, 'Reorganize the garage shelves'),
            make(3, 'Look into a standing desk'),
            make(3, 'Rename the old photo folders'),
            make(3, 'Learn one good card trick'),
            make(3, 'Find a lamp for the hallway'),
            make(3, 'Clear out the downloads folder'),
            make(3, 'Try the ramen place by the station'),
            make(3, 'Sort the box of old chargers'),
            make(3, 'Watch the talk everyone keeps sending'),
            make(3, 'Pick a new desktop wallpaper'),
            make(3, 'Learn to sharpen kitchen knives'),
          ],
        },
        archive: [
          past(11, 4, [
            make(0, 'Ship the invoice fix', '', true), make(0, 'Book the venue', 'Deposit is refundable until the 1st.', true), make(0, 'Finish the slides', '', true), make(0, 'Order the birthday cake', '', true),
            make(1, 'Water the neighbor\u2019s plants', '', true), make(1, 'Fill in the parking survey'),
            make(2, 'Compare health plans', '', true), make(2, 'Sketch the new onboarding'),
            make(3, 'Sort the cable drawer'), make(3, 'Try the bread recipe'), make(3, 'Find a better alarm sound'),
          ]),
          past(20, 11, [
            make(0, 'Get the car inspected', '', true), make(0, 'Review the contract', '', true),
            make(1, 'Drop off the library books', '', true), make(1, 'Buy printer ink', '', true), make(1, 'Cancel the trial', '', true),
            make(2, 'Draft the hiring plan', '', true), make(2, 'Talk to the accountant', '', true), make(2, 'Learn the new camera'), make(2, 'Update the will'),
          ]),
          past(34, 20, [
            make(0, 'File the quarterly taxes', '', true), make(0, 'Fix the leaking tap', '', true), make(0, 'Reply to the landlord', '', true), make(0, 'Move the domain', '', true), make(0, 'Test the restore', '', true), make(0, 'Send the reference letter', '', true),
            make(2, 'Outline the talk', '', true),
            make(3, 'Frame the poster'), make(3, 'Clean up bookmarks'),
          ]),
        ],
      },
      board('work', 'Work', [
        make(0, 'Send the quarterly numbers'),
        make(0, 'Reply to the vendor', '', true),
        make(1, 'Book a room for Tuesday'),
        make(2, 'Write the onboarding guide'),
      ]),
      board('band', 'Band', []),
    ],
  }
}
