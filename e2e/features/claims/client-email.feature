@claims @flow:client-email
Feature: Client email and approval

  Scenario: Advisor edits and approves the missing-doc email, then the client replies
    Given I am on the login page
    When I sign in with the demo password
    Then I see the claims desk
    When I open the new claim page
    And I load the demo packet
    Then I land on a claim detail page
    And I eventually see the claim state "Documents pending"
    And I eventually see the client email awaiting approval
    And the client email subject contains "Pedido de documentos"
    And the client email body contains "declaração amigável"
    When I edit the client email body to include "Cumprimentos do escritório"
    And I approve the client email
    Then I eventually see the client email as "Sent"
    And I see the client email outbox status "Sent"
    And I see the client email was decided by "demo@perito.pt"
    When I simulate the client reply
    Then I eventually see the claim state "Coverage checked"
    And I see the checklist item "Friendly statement" as "Present"

  Scenario: Advisor rejects the email and the claim needs a human
    Given I am on the login page
    When I sign in with the demo password
    Then I see the claims desk
    When I open the new claim page
    And I load the demo packet
    Then I land on a claim detail page
    And I eventually see the claim state "Documents pending"
    And I eventually see the client email awaiting approval
    When I reject the client email with reason "Pedido ao cliente desnecessário."
    Then I eventually see the client email as "Rejected"
    And I see the client email rejection reason "Pedido ao cliente desnecessário."
    And I see the client email was decided by "demo@perito.pt"
    And I eventually see the claim state "Needs human review"
