@claims @smoke @flow:claim-detail
Feature: Claim detail

  Scenario: Advisor opens the seeded claim
    Given I am on the login page
    When I sign in with the demo password
    Then I see the claims desk
    When I open the seeded claim
    Then I see "Marta Silva"
    And I see "AP-2024-88421"
    And I see "Atlântica Seguros"
    And I see "Received"
    And I see "AA-12-BB"
    And I see the audit badge
