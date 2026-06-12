# Mimpi Studio

Mimpi Studio turns prose into playable visual novel scenes through an AI-assisted production workflow.

## Language

**Scene**:
A playable visual novel unit produced from prose.
_Avoid_: Production run, workflow run, script

**Production Run**:
One execution of the AI pipeline that creates or repairs a **Scene**.
_Avoid_: Scene, render

**SceneScript**:
The validated script artifact that defines how a **Scene** plays.
_Avoid_: Scene, production run

**Prose**:
The source material that a **Production Run** adapts into a **Scene**.
_Avoid_: Prompt, story, paragraph, input

**Asset Library**:
The reusable collection of visual and audio assets available to future **Scenes**.
_Avoid_: Registry, data store

**Character**:
A proper-named person physically present in the **Prose** who can appear in the resulting **Scene**.
_Avoid_: Cast member, actor, sprite

**Cast Member**:
A reusable character identity in the **Asset Library**.
_Avoid_: Character, role, portrait

**Canonical Appearance**:
The stable physical identity of a **Cast Member** across **Scenes**.
_Avoid_: Canonical description, visual description, prompt

**Scene Appearance**:
A **Character's** visual presentation in one **Scene**, including wardrobe and props.
_Avoid_: Visual description, canonical appearance

**Background Detail**:
An unnamed person, object, or atmospheric element that belongs to a **Location** rather than the cast.
_Avoid_: Character, cast member

**Location**:
A distinct place visited by the **Prose** in narrative order.
_Avoid_: Background, setting

**Background**:
A reusable visual asset in the **Asset Library** that can depict a **Location**.
_Avoid_: Location, setting

**Production Decision**:
A human choice required before a **Production Run** can continue.
_Avoid_: Suspend, pending action, missing asset

**Production Crew**:
The specialist AI roles that collaborate during a **Production Run**.
_Avoid_: Agents, workers, pipeline steps

**Writers Room**:
The live workspace where a user watches a **Production Run** and resolves **Production Decisions**.
_Avoid_: Agent list, event stream

**Portrait**:
A visual depiction of a **Cast Member** used to show them in a **Scene**.
_Avoid_: Sprite, character, cast member

**Expression Variant**:
A **Portrait** of the same **Cast Member** with a specific emotion or expression.
_Avoid_: Sprite variation, portrait variant

## Relationships

- A **Production Run** starts from one **Prose**
- A **Production Run** produces exactly one **SceneScript**
- A **Scene** is played from exactly one **SceneScript**
- A **Production Run** may reuse assets from the **Asset Library**
- A **Character** may be portrayed by one **Cast Member**
- A **Cast Member** may portray many **Characters** across **Scenes**
- A **Cast Member** has exactly one **Canonical Appearance**
- A **Character** has one **Scene Appearance** within a **Scene**
- **Background Detail** does not require a **Cast Member**
- A **Location** may be depicted by one **Background**
- A **Background** may depict many **Locations** across **Scenes**
- A **Production Run** may pause for one or more **Production Decisions**
- The **Production Crew** works on a **Production Run**
- The **Writers Room** exposes a **Production Run** to the user
- A **Cast Member** has one or more **Portraits**
- An **Expression Variant** belongs to exactly one **Cast Member**

## Example dialogue

> **Dev:** "If a user retries generation, is that a new **Scene**?"
> **Domain expert:** "No - it is a new **Production Run** for the same intended **Scene** until we decide to save a separate playable result."

## Flagged ambiguities

- "scene" was used to mean both the playable output and the workflow attempt - resolved: **Scene** is the playable unit; **Production Run** is the workflow execution.
- "character" and "cast member" were both used for people - resolved: a **Character** comes from the **Prose**; a **Cast Member** is reusable identity in the **Asset Library**.
- Unnamed people in **Prose** are **Background Detail**, even if they speak or shape the mood, unless the user gives them a proper name.
