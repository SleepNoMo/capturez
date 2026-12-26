"""Writes the unsigned "CaptureZ Event" shortcut. Usage: make-shortcut.py OUTPUT.shortcut

It reads the event sent by the web page and adds it to the default calendar.
Sign the result with `shortcuts sign` before importing. Keep signed files out of
the repository, because the signature is tied to an Apple account.
"""
import plistlib
import sys
import uuid

FIELDS = {
    'title': 'WFCalendarItemTitle',
    'start': 'WFCalendarItemStartDate',
    'end': 'WFCalendarItemEndDate',
    'location': 'WFCalendarItemLocation',
    'notes': 'WFCalendarItemNotes',
}


def new_id():
    return str(uuid.uuid4()).upper()


def attachment(value):
    return {'Value': value, 'WFSerializationType': 'WFTextTokenAttachment'}


def output(action_id, name):
    return {'OutputUUID': action_id, 'OutputName': name, 'Type': 'ActionOutput'}


def token_text(value):
    return {
        'Value': {'string': '\ufffc', 'attachmentsByRange': {'{0, 1}': value}},
        'WFSerializationType': 'WFTextTokenString',
    }


def action(name, parameters):
    return {'WFWorkflowActionIdentifier': f'is.workflow.actions.{name}', 'WFWorkflowActionParameters': parameters}


dictionary = new_id()
actions = [action('detect.dictionary', {'UUID': dictionary, 'WFInput': attachment({'Type': 'ExtensionInput'})})]
event = {'UUID': new_id(), 'ShowWhenRun': False}
for key, parameter in FIELDS.items():
    value = new_id()
    actions.append(action('getvalueforkey', {
        'UUID': value,
        'WFInput': attachment(output(dictionary, 'Dictionary')),
        'WFDictionaryKey': key,
    }))
    event[parameter] = token_text(output(value, 'Dictionary Value'))
actions.append(action('addnewevent', event))

workflow = {
    'WFWorkflowActions': actions,
    'WFWorkflowClientVersion': '2302.0.4',
    'WFWorkflowMinimumClientVersion': 900,
    'WFWorkflowMinimumClientVersionString': '900',
    'WFWorkflowHasShortcutInputVariables': True,
    'WFWorkflowIcon': {'WFWorkflowIconGlyphNumber': 59511, 'WFWorkflowIconStartColor': 463140863},
    'WFWorkflowImportQuestions': [],
    'WFWorkflowInputContentItemClasses': ['WFStringContentItem', 'WFDictionaryContentItem'],
    'WFWorkflowOutputContentItemClasses': [],
    'WFWorkflowTypes': [],
}
with open(sys.argv[1], 'wb') as handle:
    plistlib.dump(workflow, handle, fmt=plistlib.FMT_BINARY)
