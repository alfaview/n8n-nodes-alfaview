# Limits

This page lists the limits of the nodes, of the triggers and of the alfaview API, what the nodes do
at each limit, and what you can do.

## Retry On Fail repeats creates

n8n runs the whole node again with the same input items. A create that fails for item 5 creates
items 1 to 4 a second time, and it can send their emails again.

- Do not turn on Retry On Fail for create operations.
- For registrations, use Guest Link > Find or Create with an Origin. A new run then finds the link
  that exists.
- When alfaview answers the create of a guest link or a group link with a server error (HTTP 5xx),
  the link can exist anyway. The message says to check the links of the room before a retry
  ([A create of a link ends with a server error](troubleshooting.md#a-create-of-a-link-ends-with-a-server-error)).

## The userId of a guest

A guest who joins with a guest link gets a userId. The attendance data knows a person only by this
userId. alfaview returns this userId on each guest link, and the nodes match a guest to a guest
link only by it.

- When alfaview gives a guest link no userId, Attendance > Get for Guest Link fails with the
  message `This guest link cannot be matched to attendance data.`
- New Attendance Report leaves out such a link.
- New Attendee in Room triggers once for a guest. If alfaview gives a guest a userId of another
  form, that guest triggers once a day.

## Attendance

- alfaview removes the user IDs and names from attendance after 40 days.
- Attendance > Get for Guest Link accepts a period of at most 26 hours that starts at most 39 days
  ago.
- "Attended" means connected, also in the waiting room. Minimum Minutes to Count as Attended sets a
  threshold.
- The nodes cannot match people who join with a group link to a person.

## Participants are a snapshot

Participant > Get Many and the participant events see who is connected at the time of the request.

- The events miss a short visit between two polls.
- An item can arrive up to two polls after the person connects.
- A company user who joins the waiting room of a waiting person, as a moderator can, counts as in
  the room.
- A moderator who stays alone in a waiting room looks like a waiting person.

## Lists of guest links

alfaview has no filter on the server for guest links. New Guest Link, New Group Link and New
Attendance Report read every link of the room, or of the company, on each run. The Get Many
operations of the links do the same.

- All of them read 500 links in each request, and at most 50 pages.
- Keep rooms small with Guest Link > Delete Expired. Delete Expired reads at most 20 pages (10,000
  links) in each run.
- The value `allLinksRead: false` in its output means that a second run continues.

## Recurring meetings

Meeting > Get Many, the list of meetings in the Meeting field and New Meeting show a recurring
meeting once, with its ongoing or next occurrence.

- Turn on the filter Include Every Occurrence of Meeting > Get Many to get one item for each
  occurrence that alfaview lists.
- alfaview lists no past occurrence, and no occurrence more than 90 days after the later of From
  and the time of the request. A series without an occurrence in that period gives no item.
- New Meeting triggers once, for the whole series. A series whose first occurrence starts more
  than 97 days after its creation does not trigger, because New Meeting looks at the meetings of
  the last 7 days.

### The outputs of a recurring meeting

- Every meeting output has `recurrenceRule` and `externallyManaged`.
- Meeting > Get, Create, Update and Cancel also have `nextInstance`, the start of the ongoing or
  next occurrence.
- These keys are `null` for a meeting that does not recur.
- In these four operations, `start` and `end` of a recurring meeting are those of its first
  occurrence.
- The list of meetings in alfaview does not show the guest links of a recurring meeting. So
  `guestLinkIds` is an empty list for such a meeting in Meeting > Get Many and in New Meeting.
  Meeting > Get gives the guest links.

### Externally managed meetings

Another system can manage a recurring meeting, such as an alfaview add-in of a calendar program.
That system can overwrite a change. Its `externallyManaged` is `true`.

- Meeting > Update and Meeting > Cancel read the meeting first and refuse such a meeting, without a
  change.
- To change or cancel it all the same, turn on Allow Externally Managed Meeting. Then Meeting >
  Cancel reads nothing before the cancellation.

### A recurring meeting cannot stop repeating

alfaview cannot remove the rule of a meeting. Meeting > Update can replace the rule, for example
with a rule that ends on a later date. It cannot make the meeting a single meeting again.

### The days of a series

Repeat gives a weekly series the weekday of Start, and a monthly series the day of the month of
Start. The node has no field for other weekdays or days. For them, write a Recurrence Rule, such as
`FREQ=WEEKLY;BYDAY=MO,WE`.

## Poll Times

n8n polls every minute by default, and each poll sends the requests of its event.

- Use Poll Times of 5 minutes for New Attendance Report and for the link events without a Room.
- Use every minute for New Participant in Waiting Room.

## A workflow that you turn on again

A workflow that you turn on again continues from its seen IDs. Its first poll emits what appeared
while it was off, within the time window of each event:

- the guest links, group links, rooms and meetings of the last 7 days
- the attendees of the last 24 hours
- the reports of events that ended in the last 48 hours
- every user added to the company in the meantime

## Passcodes are credentials

Passcode > Get and Passcode > Regenerate put the passcode into the execution data of every run.

## Error messages in n8n 2.16

In n8n 2.16, a node cannot read the reason of alfaview when n8n gives it the error answer as text
and not as JSON. Then the message names only the HTTP status, such as `Conflict.`. An error answer
that n8n reads as JSON keeps the message of alfaview.

## Related pages

- [Operations and trigger events](operations.md): the fields of each operation and each event.
- [Dates and time zones](dates-and-time-zones.md): the forms of a date and the time zone of a step.
- [Troubleshooting](troubleshooting.md): the messages of the nodes and what to do.
