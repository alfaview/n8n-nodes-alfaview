# Data protection

This page explains which data the nodes send and get, what the option Personal data of the
credential leaves out, and what the triggers keep in n8n. Cover this data in the data processing
agreement and the records of processing of your company.

## Where the data goes

The nodes run on your n8n server and send requests only to the alfaview API
(`https://apis.alfaview.com`). No request follows a redirect
([How the credential signs in](configuration.md#how-the-credential-signs-in)).

- The outputs of the nodes go to the next nodes of the workflow. These nodes, such as a CRM node
  or an email node, decide where the data goes from there.
- n8n can save the input and the output of each node in the executions of the workflow. The
  settings of your n8n server and of the workflow decide which executions n8n saves.

## Credentials in the outputs

- A join URL of a guest link, a group link or a meeting lets whoever has it join the room, with
  the passcode when the room requires one.
- Passcode > Get and Passcode > Regenerate put the passcode of a room into the execution data of
  every run ([Passcodes are credentials](limits.md#passcodes-are-credentials)).

No output holds access keys or the permission lists of a room.

## Personal data

The credential has the option Personal data: Include, the default, or Leave out.

With **Personal data** set to **Leave out**, the credential keeps names and email addresses out of
your workflows:

- Your workflows get no names and no email addresses. They also get no title, city or initials of
  a user, and no meeting titles, agendas, waiting room welcome notes or origins. These values are
  empty, and every key of an item stays.
- alfaview names a meeting room after the meeting title, so the name of a meeting room is empty
  too.
- IDs, times, counts, the names of other rooms and join URLs stay. With the API key, an ID still
  leads to a person, so the data that stays is still personal data.
- What a workflow sends to alfaview, such as the email address of a new guest, passes through n8n
  as before.
- The nodes read alfaview's answers on your n8n server. Leave out decides what your workflows get.
- The option belongs to the credential. A workflow with another credential set to Include gets the
  full data.

### Lists and searches with Leave out

With Leave out, the lists of users, guest links and meetings show an ID, a date or a start in
place of a name. A search in these lists finds the ID, the date or the start.

### Errors with Leave out

Guest Link > Create, Find or Create and Update, User > Invite, and User > Get Many with an email
address send names or email addresses to alfaview. With Leave out, their errors keep these values
out:

- When alfaview refuses the input, the message names the field, not the reason of alfaview. That
  reason can repeat an email address.
- When alfaview gives no answer, the error keeps the message of n8n. It leaves out the request with
  the values of the node.

### A change of the option

A change of the option applies to every workflow of the credential from its next run. A name that
a workflow maps becomes empty, and a step that tags the attended email addresses tags nobody.

For new workflows that need no names, add a second credential with Leave out. Workflows that map a
name or an email address from alfaview need Include. An example is
[the attendance tags of a webinar](examples.md#tag-the-attendees-of-a-webinar).

[The option Personal data](configuration.md#the-option-personal-data) gives the values of the
property and the message for a value that it does not offer.

## What the triggers keep

Each event keeps the IDs that it saw in the static data of its workflow. The seen IDs hold IDs and
times only, no names and no email addresses.

n8n asks that a workflow keeps its static data small. These are typical sizes:

- New Guest Link with 1,600 webinar links in 8 days uses about 100 kB.
- New User with 1,000 users uses about 50 kB.
- New Attendee in Room uses less than 20 kB, and the other events use a few kB.

In a company with many rooms and links, use a Room and an Origin Contains filter. New User keeps
every user ID without an end date. Thus a short empty answer or a pause does not trigger the event
for every user.

## Related pages

- [Configuration](configuration.md): the fields of the credential and the permissions of the
  alfaview user.
- [Limits](limits.md): the limits of the nodes and of the triggers.
- [Build common workflows](examples.md): workflows for webinars, waiting rooms, cleanups and
  statistics.
