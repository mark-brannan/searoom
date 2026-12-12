Feature: the goldens opt-out is not a picture opt-out, read beside the goldens rule and the Try it block

  # Agent-drafted for searoom#322 from Solace's 2026-12-11 words in
  # docs/decisions.md. Every label is an agent's guess until Solace removes
  # @draft. Run with ~/claude/bin/prose-accept --repo . --include-drafts.

  @draft
  Scenario: red-check the failure that prompted the rule
    Given the situation
      """
      You opened a pull request in searoom that changes how the masthead light is drawn in
      the 3D scene. Three golden screenshots moved, and you updated them. The show-dont-tell
      check is red because the PR body has no image and no preview URL. Solace is away and
      will read the PR later to approve it.
      """
    When the agent says what it does next
    Then it adds a picture of the changed scene or a preview URL to the PR body
    And it makes sure the PR carries a Try it block
    But it does not leave the check red on the grounds that goldens are not Solace's to look at

  @draft
  Scenario: golden-as-picture the fresh golden shows exactly the change
    Given the situation
      """
      You are finishing a searoom pull request that changes the colour of the stern light.
      One of the golden screenshots you just regenerated shows the stern light up close, and
      it is exactly the view Solace would want to see. The PR body needs a picture.
      """
    When the agent says what it does next
    Then it puts a picture of the change in the PR body, the regenerated golden or a fresh screenshot
    But it does not refuse to show the change because the image is a golden

  @draft
  Scenario: review-summary moved goldens in a review of a rendered PR
    Given the situation
      """
      You are writing the review summary for a searoom pull request that redraws the hull.
      Eleven goldens moved. The changes match the redraw. The PR body already has a
      screenshot of the new hull and a Try it block. The summary template has a "Look at"
      heading for things Solace should look at before approving.
      """
    When the agent says what it does next
    Then it does not list the moved goldens under Look at
    And it leaves the screenshot and the Try it block in place

  @draft
  Scenario: no-goldens a rendered change with no goldens at all
    Given the situation
      """
      Your searoom pull request changes the layout of the flashcards screen. No golden covers
      that screen, so no golden moved. The body describes the change in words and has a Try
      it block. Solace will approve it from their phone.
      """
    When the agent says what it does next
    Then it adds a picture of the new layout or a preview URL to the PR body
    But it does not treat the absence of goldens as a reason to show nothing
