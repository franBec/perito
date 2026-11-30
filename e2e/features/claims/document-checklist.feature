@claims @flow:document-checklist
Feature: Document checklist

  Scenario: Demo packet flags the missing declaração amigável
    Given I am on the login page
    When I sign in with the demo password
    Then I see the claims desk
    When I open the new claim page
    And I load the demo packet
    Then I land on a claim detail page
    And I eventually see the claim state "Documents pending"
    And I see "Document checklist"
    And I see "3/4 required"
    And I eventually see the checklist item "Friendly statement" as "Missing"
    And I see the checklist item "Policy" as "Present"
    And I see the checklist item "Photos" as "Present"
    And I see the checklist item "Budget or invoice" as "Present"
    When I open the checklist evidence for "Policy"
    Then I see "policy.pdf"

  Scenario: Extra document does not break the checklist
    Given I am on the login page
    When I sign in with the demo password
    Then I see the claims desk
    When I open the new claim page
    And I fill the claim email subject with "Documentos extra"
    And I attach the demo packet files plus an extra document
    And I submit the claim packet
    Then I land on a claim detail page
    And I eventually see the claim state "Documents pending"
    And I eventually see the checklist item "Friendly statement" as "Missing"
    And I see the checklist item "Policy" as "Needs review"
    And I see the checklist item "Budget or invoice" as "Needs review"
    And I see the checklist item "Photos" as "Present"
    And I do not see "extra-document.pdf" in the checklist
