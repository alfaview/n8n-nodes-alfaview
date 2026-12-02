# Troubleshooting

Find the message of a node, then fix its cause with the entry of this page.

## Find the message

- n8n shows the message of a failed node in the output of the node, and in the execution of the
  workflow.
- When alfaview refuses a request, the message says what alfaview refused and what to do. The
  description of the error can give the reason of alfaview.
- With Continue On Fail in the settings of the node, a failed item becomes an item with `error`,
  and the other items run.

## The alfaview user lacks a permission

You see: `The API key's user is not allowed to do this (...). Give that user the needed room or user permission.`
The brackets hold the reason of alfaview, which is also the description of the error.

Why: the alfaview user of the credential needs another permission in the room or in the company.

What to do: follow the message
([The alfaview user and its permissions](configuration.md#the-alfaview-user-and-its-permissions)).

## The credential test fails

You see: `alfaview rejected the Company ID, Client ID or API Key. Check the three values.`

Why: one of the three values does not match an active alfaview API key.

What to do: enter the three values again. Then select **Save**, and wait until the test of the
credential passes ([The credential test](configuration.md#the-credential-test)).

## The alfaview account is not active

You see: `The alfaview account that owns this API key is not active.`

Why: alfaview refused the sign-in of the credential, because the alfaview account that owns the
API key is not active.

What to do: wait until the account is active again, or ask an administrator of your alfaview
company. Then select **Save** in the editor of the credential, and wait until the test passes.

## A room has no waiting room

You see: `This room has no waiting room. Turn on Enable Waiting Room with Room > Update or in alfaview.`

Why: New Participant in Waiting Room watches the waiting room, and the waiting room of this room is
off.

What to do: turn on **Enable Waiting Room** with Room > Update, or in alfaview. Then test the
trigger again.

## A node needs a room

You see: `Watching all rooms needs the user permissions List Rooms and Room Admin. Choose a room instead.`
Guest Link > Get Many and Group Link > Get Many say Searching in place of Watching.

Why: with **Room** empty, the node watches or searches every room, which needs both user
permissions.

What to do: choose a room in the node. To work across every room, give the alfaview user the user
permissions **List Rooms** and **Room Admin**.

## A date is refused as ambiguous

You see: `Start: 05/10/2026 is ambiguous. Use 05.10.2026 or 2026-10-05.`

Why: in a date with slashes, the day and the month could each be the first part.

What to do: give the date with dots, day first (`05.10.2026`), or in ISO 8601 (`2026-10-05`), as
[the forms of a date and time](dates-and-time-zones.md#the-forms-of-a-date-and-time) show.

## New Attendance Report fails on every poll

You see: `The API key's user is not allowed to do this (...). Give that user the needed room or user permission.`
New Attendance Report fails with it on every poll. Each failed poll runs the error workflow, when
the workflow has one.

Why: the trigger does not record an event whose attendance request fails. So each poll tries the
event again until the event leaves the window of 48 hours.

What to do: give the alfaview user of the credential the permissions in the room. Or set the Room
of the trigger to a room where the user has them.

## A create of a link ends with a server error

You see: `alfaview reported an error while saving the guest link. The link may still have been created, ...`
For a group link, the message names the group link.

Why: alfaview answered the create with a server error (HTTP 5xx), but the link can exist anyway.

What to do: check the links of the room before you run the workflow again. For a guest link,
Guest Link > Find or Create finds the link of the first run and creates no second one
([Retry On Fail repeats creates](limits.md#retry-on-fail-repeats-creates)).

## The passcode of a room is not found

You see: `alfaview could not find the room. It was deleted, or this credential cannot see it.`

Why: Passcode > Get fails for a room that alfaview does not find, or that the credential cannot
see. For a room without a passcode, it gives no item and no message.

What to do: choose the room again from the list, or give the alfaview user of the credential its
permissions in the room.

## The option Personal data has another value

You see: `Personal data must be include or omit, or empty for include.`

Why: the property `personalData` of the credential has a value that it does not offer, for example
from an expression. Every operation, event and list then stops before any request.

What to do: set Personal data of the credential to Include or Leave out
([The option Personal data](configuration.md#the-option-personal-data)).

## Questions

### Which time zone does a node use for a date without an offset?

The **Time Zone** field of the operation, where it has one, else the time zone of the workflow
(workflow Settings > Timezone). When that name is not a valid time zone, the node uses
Europe/Berlin. Set the time zone of each workflow
([The time zone of a step](dates-and-time-zones.md#the-time-zone-of-a-step)).

### Does the trigger start a workflow for items that exist already?

No, it starts with the new ones. When you turn a workflow on for the first time, the trigger
records every item that exists. From then on, each check starts the workflow for the items that
are new ([Trigger events](operations.md#trigger-events)).

### What is the difference between a room and a breakout room?

A breakout room is a smaller room inside a room, where people work in groups. It belongs to one
room and goes when the room is deleted. Your workflows create, rename and delete breakout rooms
with the resource **Breakout Room**.

## Next steps

- [Configuration](configuration.md): the credential and the permissions of the alfaview user.
- [Limits](limits.md): the limits of the nodes, of the triggers and of the alfaview API.
